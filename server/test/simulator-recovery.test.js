import { afterEach, expect, it, vi } from 'vitest';
import { createSimulator } from '../src/simulator/simulator.js';

afterEach(() => vi.useRealTimers());

it('reschedules after a failed Redis leader acquisition', async () => {
  vi.useFakeTimers();
  const lease = {
    renew: vi.fn().mockResolvedValue(true),
    release: vi.fn().mockResolvedValue(undefined),
  };
  const coordinator = {
    acquireLeadership: vi
      .fn()
      .mockRejectedValueOnce(new Error('Redis unavailable'))
      .mockResolvedValue(lease),
    runDelivery: vi.fn().mockResolvedValue({ seq: 1, cycleNumber: 1 }),
  };
  const simulator = createSimulator({
    coordinator,
    intervalMs: 3000,
    logger: { error() {}, info() {} },
  });
  try {
    simulator.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(coordinator.acquireLeadership).toHaveBeenCalledTimes(2);
    expect(coordinator.runDelivery).toHaveBeenCalledTimes(1);
  } finally {
    await simulator.stop();
  }
});
