const EXTRA_TYPES = new Set(['none', 'wide', 'noBall', 'bye', 'legBye']);
const WICKET_TYPES = new Set(['bowled', 'caught', 'lbw', 'runOut', 'stumped']);
const BOWLER_WICKETS = new Set(['bowled', 'caught', 'lbw', 'stumped']);

function invariant(condition, message) {
  if (!condition) throw new Error(`Invalid cricket transition: ${message}`);
}

export function formatOvers(legalBalls) {
  invariant(
    Number.isInteger(legalBalls) && legalBalls >= 0,
    'legal balls must be a nonnegative integer',
  );
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function currentRunRate(runs, legalBalls) {
  return legalBalls === 0 ? 0 : (runs * 6) / legalBalls;
}

export function requiredRunRate(target, runs, legalBalls, maxOvers = 20) {
  if (!target || runs >= target) return 0;
  const remainingBalls = Math.max(maxOvers * 6 - legalBalls, 1);
  return ((target - runs) * 6) / remainingBalls;
}

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function validateState(state, maxOvers) {
  invariant(state.status === 'live', 'innings is not live');
  invariant(
    Number.isInteger(state.runs) && state.runs >= 0,
    'runs are invalid',
  );
  invariant(
    Number.isInteger(state.wickets) && state.wickets >= 0 && state.wickets < 10,
    'wickets are invalid',
  );
  invariant(
    Number.isInteger(state.legalBalls) &&
      state.legalBalls >= 0 &&
      state.legalBalls < maxOvers * 6,
    'legal-ball count is invalid',
  );
  invariant(
    state.strikerId &&
      state.nonStrikerId &&
      state.strikerId !== state.nonStrikerId,
    'batting ends are invalid',
  );
  invariant(state.currentBowlerId, 'current bowler is required');
}

function normalizeDelivery(delivery) {
  const extraType = delivery.extraType ?? 'none';
  const batterRuns = delivery.batterRuns ?? 0;
  const extraRuns = delivery.extraRuns ?? 0;
  invariant(EXTRA_TYPES.has(extraType), 'unsupported extra type');
  invariant(
    Number.isInteger(batterRuns) &&
      batterRuns >= 0 &&
      batterRuns <= 6 &&
      batterRuns !== 5,
    'batter runs are invalid',
  );
  invariant(
    Number.isInteger(extraRuns) && extraRuns >= 0 && extraRuns <= 7,
    'extra runs are invalid',
  );
  if (extraType === 'none')
    invariant(extraRuns === 0, 'normal delivery cannot contain extras');
  if (extraType === 'wide')
    invariant(
      batterRuns === 0 && extraRuns >= 1,
      'wide requires at least one extra and no batter runs',
    );
  if (extraType === 'noBall')
    invariant(extraRuns === 1, 'no-ball extra must be exactly one');
  if (extraType === 'bye' || extraType === 'legBye')
    invariant(
      batterRuns === 0 && extraRuns >= 1,
      'bye extras cannot include batter runs',
    );
  const isLegal = extraType !== 'wide' && extraType !== 'noBall';
  return {
    ...delivery,
    batterRuns,
    extraRuns,
    extraType,
    isLegal,
    totalRuns: batterRuns + extraRuns,
  };
}

function validateWicket(wicket, delivery, state) {
  if (!wicket) return;
  invariant(WICKET_TYPES.has(wicket.type), 'unsupported wicket type');
  invariant(
    wicket.playerId === state.strikerId ||
      wicket.playerId === state.nonStrikerId,
    'dismissed player is not batting',
  );
  if (delivery.extraType === 'noBall')
    invariant(wicket.type === 'runOut', 'only run out is valid on a no-ball');
  if (delivery.extraType === 'wide')
    invariant(
      wicket.type === 'runOut' || wicket.type === 'stumped',
      'wicket type is invalid on a wide',
    );
  if (!delivery.isLegal)
    invariant(
      !['bowled', 'caught', 'lbw'].includes(wicket.type),
      'wicket requires a legal delivery',
    );
}

function cloneState(state) {
  return {
    ...state,
    batters: Object.fromEntries(
      Object.entries(state.batters).map(([id, stats]) => [id, { ...stats }]),
    ),
    bowlers: Object.fromEntries(
      Object.entries(state.bowlers).map(([id, stats]) => [id, { ...stats }]),
    ),
  };
}

export function applyDelivery(state, rawDelivery, { maxOvers = 20 } = {}) {
  validateState(state, maxOvers);
  const delivery = normalizeDelivery(rawDelivery);
  validateWicket(delivery.wicket, delivery, state);
  const next = cloneState(state);
  const strikerAtStart = state.strikerId;
  const bowlerId = state.currentBowlerId;
  const batter = next.batters[strikerAtStart];
  const bowler = next.bowlers[bowlerId];
  invariant(batter, 'striker statistics are missing');
  invariant(bowler, 'bowler statistics are missing');

  next.runs += delivery.totalRuns;
  next.extras += delivery.extraRuns;
  batter.runs += delivery.batterRuns;
  if (delivery.isLegal) batter.balls += 1;
  if (delivery.batterRuns === 4) batter.fours += 1;
  if (delivery.batterRuns === 6) batter.sixes += 1;
  if (delivery.isLegal) {
    next.legalBalls += 1;
    bowler.legalBalls += 1;
  }
  bowler.runsConceded +=
    delivery.batterRuns +
    (['wide', 'noBall'].includes(delivery.extraType) ? delivery.extraRuns : 0);
  if (delivery.extraType === 'wide') bowler.wides += delivery.extraRuns;
  if (delivery.extraType === 'noBall') bowler.noBalls += delivery.extraRuns;

  if (delivery.totalRuns % 2 === 1)
    [next.strikerId, next.nonStrikerId] = [next.nonStrikerId, next.strikerId];

  if (delivery.wicket) {
    next.wickets += 1;
    const dismissed = next.batters[delivery.wicket.playerId];
    dismissed.dismissal = {
      type: delivery.wicket.type,
      bowlerId: BOWLER_WICKETS.has(delivery.wicket.type) ? bowlerId : null,
    };
    if (BOWLER_WICKETS.has(delivery.wicket.type)) bowler.wickets += 1;
    if (next.wickets < 10) {
      invariant(
        next.nextBatterIndex < next.battingOrder.length,
        'no batter is available after wicket',
      );
      const incomingId = next.battingOrder[next.nextBatterIndex];
      next.nextBatterIndex += 1;
      if (next.strikerId === delivery.wicket.playerId)
        next.strikerId = incomingId;
      else if (next.nonStrikerId === delivery.wicket.playerId)
        next.nonStrikerId = incomingId;
      else
        throw new Error(
          'Invalid cricket transition: dismissed player changed ends incorrectly',
        );
    }
  }

  const overCompleted = delivery.isLegal && next.legalBalls % 6 === 0;
  const chaseCompleted = Boolean(next.target && next.runs >= next.target);
  const inningsCompleted =
    chaseCompleted || next.wickets >= 10 || next.legalBalls >= maxOvers * 6;
  if (overCompleted && !inningsCompleted) {
    [next.strikerId, next.nonStrikerId] = [next.nonStrikerId, next.strikerId];
    invariant(
      rawDelivery.nextBowlerId,
      'next bowler is required after a completed over',
    );
    invariant(
      next.bowlers[rawDelivery.nextBowlerId],
      'next bowler statistics are missing',
    );
    next.currentBowlerId = rawDelivery.nextBowlerId;
  }
  if (inningsCompleted) next.status = 'completed';

  const score = {
    runs: next.runs,
    wickets: next.wickets,
    legalBalls: next.legalBalls,
    overs: formatOvers(next.legalBalls),
    runRate: currentRunRate(next.runs, next.legalBalls),
    target: next.target ?? null,
    runsRequired: next.target ? Math.max(next.target - next.runs, 0) : null,
    ballsRemaining: next.target
      ? Math.max(maxOvers * 6 - next.legalBalls, 0)
      : null,
    requiredRunRate: next.target
      ? requiredRunRate(next.target, next.runs, next.legalBalls, maxOvers)
      : null,
  };

  return {
    state: next,
    delivery: {
      batterRuns: delivery.batterRuns,
      extraRuns: delivery.extraRuns,
      extraType: delivery.extraType,
      totalRuns: delivery.totalRuns,
      isLegal: delivery.isLegal,
      wicket: delivery.wicket ?? null,
    },
    strikerAtStart,
    bowlerId,
    overCompleted,
    inningsCompleted,
    chaseCompleted,
    score,
  };
}

export function determineMatchResult(firstInnings, secondInnings, teams) {
  invariant(
    firstInnings.status === 'completed' && secondInnings.status === 'completed',
    'both innings must be completed',
  );
  if (secondInnings.runs >= secondInnings.target) {
    const wicketsRemaining = 10 - secondInnings.wickets;
    return {
      winnerTeamId: secondInnings.battingTeamId,
      text: `${teams[secondInnings.battingTeamId].name} won by ${wicketsRemaining} wickets`,
    };
  }
  if (secondInnings.runs === firstInnings.runs)
    return { winnerTeamId: null, text: 'Match tied' };
  const margin = firstInnings.runs - secondInnings.runs;
  return {
    winnerTeamId: firstInnings.battingTeamId,
    text: `${teams[firstInnings.battingTeamId].name} won by ${margin} runs`,
  };
}
