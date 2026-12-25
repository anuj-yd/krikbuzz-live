import { expect, it } from 'vitest';
import { applyContiguous } from '../src/app/use-match-feed.js';

it('detects gaps and resumes at the last applied sequence across cycle changes', () => {
  const state = {
    cursor: 42,
    balls: [{ type: 'ball', matchId: 'demo', cycleId: 'previous', seq: 42 }],
  };
  const next = { type: 'ball', matchId: 'demo', cycleId: 'current', seq: 43 };
  expect(applyContiguous(state, { ...next, seq: 42 })).toBe(state);
  expect(applyContiguous(state, { ...next, seq: 44 })).toBeNull();
  const recovered = applyContiguous(state, next);
  expect(recovered.cursor).toBe(43);
  expect(recovered.balls.map(({ cycleId }) => cycleId)).toEqual([
    'current',
    'previous',
  ]);
  expect(applyContiguous(recovered, next)).toBe(recovered);
});
