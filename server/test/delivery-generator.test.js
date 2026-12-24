import { describe, expect, it } from 'vitest';
import { createInningsState, DEMO_TEAMS } from '../src/cricket/demo-match.js';
import { createDeliveryGenerator } from '../src/simulator/delivery-generator.js';

describe('delivery generator', () => {
  it('produces a repeatable weighted outcome sequence from a seed', () => {
    const state = createInningsState({
      inningsNumber: 1,
      battingTeam: DEMO_TEAMS[0],
      bowlingTeam: DEMO_TEAMS[1],
    });
    const first = createDeliveryGenerator({ seed: 42 });
    const second = createDeliveryGenerator({ seed: 42 });
    const firstSequence = Array.from({ length: 20 }, () => first.next(state));
    const secondSequence = Array.from({ length: 20 }, () => second.next(state));
    expect(firstSequence).toEqual(secondSequence);
    expect(
      firstSequence.every((delivery) => Number.isInteger(delivery.batterRuns)),
    ).toBe(true);
  });
});
