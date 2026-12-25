import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/app-error.js';

const script = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 10000)
if redis.call('ZCARD', KEYS[1]) >= 5 then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.ceil((tonumber(oldest[2]) + 10000 - now) / 1000)
end
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 10000)
return 0
`;

export function chatRateLimit(redisClient, feature = 'chat') {
  return async (request, response, next) => {
    let retryAfter;
    try {
      if (!redisClient.isReady) throw new Error('Redis unavailable');
      retryAfter = await redisClient.eval(script, {
        keys: [`krikbuzz:${feature}-rate:${request.user.id}`],
        arguments: [randomUUID()],
      });
    } catch {
      throw new AppError(
        feature === 'chat'
          ? 'Chat is temporarily unavailable'
          : 'Match Q&A is temporarily unavailable',
        {
          statusCode: 503,
          code: feature === 'chat' ? 'CHAT_UNAVAILABLE' : 'ASK_UNAVAILABLE',
        },
      );
    }
    if (retryAfter > 0) {
      response.set('Retry-After', String(retryAfter));
      throw new AppError(
        feature === 'chat'
          ? 'Too many chat attempts'
          : 'Too many match questions',
        {
          statusCode: 429,
          code: feature === 'chat' ? 'CHAT_RATE_LIMITED' : 'ASK_RATE_LIMITED',
        },
      );
    }
    next();
  };
}
