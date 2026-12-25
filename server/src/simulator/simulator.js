export function createSimulator({
  coordinator,
  intervalMs,
  logger,
  publicId = 'demo',
}) {
  let timer;
  let lease;
  let running = false;
  let stopped = false;

  async function schedule() {
    if (stopped) return;
    const tickStartedAt = Date.now();
    if (running) return;
    running = true;
    try {
      if (!lease)
        lease = await coordinator.acquireLeadership(
          publicId,
          Math.max(intervalMs * 3, 10_000),
        );
      if (lease && !stopped) {
        const renewed = await lease.renew();
        if (!renewed) lease = null;
        else {
          const ball = await coordinator.runDelivery(publicId);
          logger.info(
            { seq: ball.seq, cycleNumber: ball.cycleNumber },
            'Simulated delivery committed',
          );
        }
      }
    } catch (error) {
      logger.error({ err: error }, 'Simulator tick failed');
    } finally {
      running = false;
    }
    if (stopped) return;
    const nextDelay = Math.max(intervalMs - (Date.now() - tickStartedAt), 0);
    timer = setTimeout(() => void schedule(), nextDelay);
  }

  return {
    start() {
      stopped = false;
      void schedule();
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (lease) await lease.release();
      lease = null;
    },
  };
}
