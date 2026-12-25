import { expect, it } from 'vitest';
import { updateBallFeed } from '../src/app/ball-feed-state.js';

it('replaces fallback commentary for one sequence and ignores duplicate balls', () => {
  const ball = { type: 'ball', seq: 1, commentary: 'Fallback' };
  const balls = updateBallFeed([], ball);
  const updated = updateBallFeed(balls, {
    type: 'commentary',
    ballSeq: 1,
    text: 'Verified wording',
  });
  expect(updateBallFeed(updated, ball)).toEqual([
    { ...ball, commentary: 'Verified wording' },
  ]);
});
