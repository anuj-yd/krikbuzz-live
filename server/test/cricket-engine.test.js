import { describe, expect, it } from 'vitest';
import { createInningsState, DEMO_TEAMS } from '../src/cricket/demo-match.js';
import {
  applyDelivery,
  currentRunRate,
  determineMatchResult,
  formatOvers,
  requiredRunRate,
} from '../src/cricket/engine.js';

function state(overrides = {}) {
  return {
    ...createInningsState({
      inningsNumber: 1,
      battingTeam: DEMO_TEAMS[0],
      bowlingTeam: DEMO_TEAMS[1],
    }),
    ...overrides,
  };
}

describe('pure cricket engine', () => {
  it('applies normal runs, a boundary, batter stats, and bowler stats', () => {
    const first = applyDelivery(state(), { batterRuns: 2 });
    expect(first.state).toMatchObject({ runs: 2, legalBalls: 1, wickets: 0 });
    expect(first.state.batters['com-1']).toMatchObject({ runs: 2, balls: 1 });
    const boundary = applyDelivery(first.state, { batterRuns: 4 });
    expect(boundary.state.batters['com-1']).toMatchObject({
      runs: 6,
      balls: 2,
      fours: 1,
    });
    expect(boundary.state.bowlers['met-9']).toMatchObject({
      legalBalls: 2,
      runsConceded: 6,
    });
  });

  it('does not count wides or no-balls as legal deliveries', () => {
    const wide = applyDelivery(state(), {
      batterRuns: 0,
      extraType: 'wide',
      extraRuns: 1,
    });
    expect(wide.state).toMatchObject({ runs: 1, extras: 1, legalBalls: 0 });
    expect(wide.state.bowlers['met-9']).toMatchObject({
      wides: 1,
      legalBalls: 0,
    });
    const noBall = applyDelivery(wide.state, {
      batterRuns: 4,
      extraType: 'noBall',
      extraRuns: 1,
    });
    expect(noBall.state).toMatchObject({ runs: 6, extras: 2, legalBalls: 0 });
    expect(noBall.state.batters['com-2']).toMatchObject({
      runs: 4,
      balls: 0,
      fours: 1,
    });
  });

  it('rotates strike on odd runs and at the end of an over', () => {
    const single = applyDelivery(state(), { batterRuns: 1 });
    expect(single.state.strikerId).toBe('com-2');
    const endState = state({ legalBalls: 5 });
    const sixth = applyDelivery(endState, {
      batterRuns: 1,
      nextBowlerId: 'met-10',
    });
    expect(sixth.overCompleted).toBe(true);
    expect(sixth.state.strikerId).toBe('com-1');
    expect(sixth.state.currentBowlerId).toBe('met-10');
  });

  it('records valid wickets and rejects impossible wickets', () => {
    const wicket = applyDelivery(state(), {
      batterRuns: 0,
      wicket: { type: 'bowled', playerId: 'com-1' },
    });
    expect(wicket.state.wickets).toBe(1);
    expect(wicket.state.strikerId).toBe('com-3');
    expect(wicket.state.bowlers['met-9'].wickets).toBe(1);
    expect(() =>
      applyDelivery(state(), {
        batterRuns: 0,
        extraType: 'noBall',
        extraRuns: 1,
        wicket: { type: 'bowled', playerId: 'com-1' },
      }),
    ).toThrow('only run out is valid on a no-ball');
    expect(() =>
      applyDelivery(state(), {
        batterRuns: 0,
        wicket: { type: 'caught', playerId: 'not-batting' },
      }),
    ).toThrow('dismissed player is not batting');
  });

  it('formats integer legal balls and computes run rates without decimal-over arithmetic', () => {
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(17)).toBe('2.5');
    expect(currentRunRate(30, 18)).toBe(10);
    expect(requiredRunRate(101, 50, 60, 20)).toBe(5.1);
  });

  it('completes an innings at the legal-ball limit', () => {
    const final = applyDelivery(
      state({ legalBalls: 5 }),
      { batterRuns: 0 },
      { maxOvers: 1 },
    );
    expect(final.inningsCompleted).toBe(true);
    expect(final.state.status).toBe('completed');
    expect(final.score.overs).toBe('1.0');
  });

  it('completes an innings when the tenth wicket falls', () => {
    const tenth = applyDelivery(state({ wickets: 9, nextBatterIndex: 10 }), {
      batterRuns: 0,
      wicket: { type: 'caught', playerId: 'com-1' },
    });
    expect(tenth.inningsCompleted).toBe(true);
    expect(tenth.state).toMatchObject({ status: 'completed', wickets: 10 });
  });

  it('completes a chase immediately and calculates the match result', () => {
    const chaseState = createInningsState({
      inningsNumber: 2,
      battingTeam: DEMO_TEAMS[1],
      bowlingTeam: DEMO_TEAMS[0],
      target: 5,
    });
    const chase = applyDelivery(chaseState, { batterRuns: 6 });
    expect(chase.chaseCompleted).toBe(true);
    expect(chase.inningsCompleted).toBe(true);
    const first = { ...state(), status: 'completed', runs: 4 };
    const teams = Object.fromEntries(
      DEMO_TEAMS.map((team) => [team.teamId, team]),
    );
    expect(determineMatchResult(first, chase.state, teams)).toMatchObject({
      winnerTeamId: 'meteors',
    });
  });

  it('rejects transitions after completion and inconsistent extras', () => {
    expect(() =>
      applyDelivery(state({ status: 'completed' }), { batterRuns: 0 }),
    ).toThrow('innings is not live');
    expect(() =>
      applyDelivery(state(), {
        batterRuns: 2,
        extraType: 'wide',
        extraRuns: 1,
      }),
    ).toThrow('wide requires');
  });
});
