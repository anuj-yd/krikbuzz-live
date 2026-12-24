import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/app-error.js';

const releaseScript = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

const renewScript = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`;

export function createSimulationCoordinator({
  redisClient,
  MatchModel,
  deliveryService,
  generator,
}) {
  async function acquireLease(key, owner, ttlMs) {
    return (
      (await redisClient.set(key, owner, { NX: true, PX: ttlMs })) === 'OK'
    );
  }

  async function releaseLease(key, owner) {
    await redisClient.eval(releaseScript, { keys: [key], arguments: [owner] });
  }

  return {
    async runDelivery(publicId) {
      const owner = randomUUID();
      const key = `simulator:turn:${publicId}`;
      if (!(await acquireLease(key, owner, 10_000))) {
        throw new AppError('Another delivery is already in progress', {
          statusCode: 409,
          code: 'SIMULATOR_BUSY',
        });
      }
      try {
        const fencedMatch = await MatchModel.findOneAndUpdate(
          { publicId, status: 'live' },
          { $inc: { simulatorFence: 1 } },
          { returnDocument: 'after' },
        ).exec();
        if (!fencedMatch)
          throw new AppError('Match was not found', {
            statusCode: 404,
            code: 'MATCH_NOT_FOUND',
          });
        const delivery = generator.next(fencedMatch.currentInnings);
        return await deliveryService.commitDelivery({
          publicId,
          delivery,
          fence: fencedMatch.simulatorFence,
        });
      } finally {
        await releaseLease(key, owner);
      }
    },

    async acquireLeadership(publicId, ttlMs = 10_000) {
      const owner = randomUUID();
      const key = `simulator:leader:${publicId}`;
      if (!(await acquireLease(key, owner, ttlMs))) return null;
      return {
        async renew() {
          return (
            (await redisClient.eval(renewScript, {
              keys: [key],
              arguments: [owner, String(ttlMs)],
            })) === 1
          );
        },
        async release() {
          await releaseLease(key, owner);
        },
      };
    },
  };
}
