import { randomUUID } from 'node:crypto';

export const channelFor = (id) => `krikbuzz:balls:${id}`;

export function startDispatcher({ Outbox, publisher, logger }) {
  let running;
  async function dispatch() {
    if (!publisher.isReady) return;
    for (let i = 0; i < 100; i += 1) {
      const claim = randomUUID();
      const event = await Outbox.findOneAndUpdate(
        {
          type: {
            $in: [
              'ball.persisted',
              'leaderboard.updated',
              'chat.approved',
              'commentary.generated',
              'innings_summary.generated',
            ],
          },
          status: { $in: ['pending', 'processing'] },
          availableAt: { $lte: new Date() },
        },
        {
          $set: {
            status: 'processing',
            claim,
            availableAt: new Date(Date.now() + 5000),
          },
          $inc: { attempts: 1 },
        },
        { sort: { availableAt: 1, _id: 1 }, returnDocument: 'after' },
      ).lean();
      if (!event) return;
      await publisher.publish(
        channelFor(event.payload.matchId),
        JSON.stringify(event.payload),
      );
      await Outbox.updateOne(
        { _id: event._id, claim },
        { $set: { status: 'published' }, $unset: { claim: 1 } },
      );
    }
  }
  const timer = setInterval(() => {
    if (!running)
      running = dispatch()
        .catch((err) => logger.warn({ err }, 'Outbox dispatch failed'))
        .finally(() => {
          running = undefined;
        });
  }, 50);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
