export function createSimulator({
  coordinator,
  intervalMs,
  logger,
  publicId = 'demo',
}) {
  let timer;
  let lease;
  let activeTick;
  let stopped = false;

  function runTick() {
    activeTick = schedule();
  }

  async function schedule() {
    if (stopped) return;
    const tickStartedAt = Date.now();
    try {
      if (!lease)
        lease = await coordinator.acquireLeadership(
          publicId,
          Math.max(intervalMs * 3, 10_000),
        );
      if (lease && !stopped) {
        const renewed = await lease.renew();
        if (!renewed) lease = null;
        else if (!stopped) {
          const ball = await coordinator.runDelivery(publicId);
          logger.info(
            { seq: ball.seq, cycleNumber: ball.cycleNumber },
            'Simulated delivery committed',
          );
        }
      }
    } catch (error) {
      logger.error({ err: error }, 'Simulator tick failed');
    }
    if (stopped) return;
    const nextDelay = Math.max(intervalMs - (Date.now() - tickStartedAt), 0);
    timer = setTimeout(runTick, nextDelay);
  }

  return {
    start() {
      if (!stopped && activeTick) return;
      stopped = false;
      runTick();
    },
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await activeTick;
      if (lease) await lease.release();
      lease = null;
    },
  };
}
