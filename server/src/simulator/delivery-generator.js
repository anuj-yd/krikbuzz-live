import { createSeededRandom } from './random.js';

const outcomes = [
  { weight: 31, delivery: { batterRuns: 0 } },
  { weight: 28, delivery: { batterRuns: 1 } },
  { weight: 10, delivery: { batterRuns: 2 } },
  { weight: 2, delivery: { batterRuns: 3 } },
  { weight: 13, delivery: { batterRuns: 4 } },
  { weight: 5, delivery: { batterRuns: 6 } },
  { weight: 4, delivery: { batterRuns: 0, extraType: 'wide', extraRuns: 1 } },
  { weight: 2, delivery: { batterRuns: 1, extraType: 'noBall', extraRuns: 1 } },
  { weight: 2, delivery: { batterRuns: 0, extraType: 'legBye', extraRuns: 1 } },
  { weight: 3, wicket: true },
];

const totalWeight = outcomes.reduce((sum, outcome) => sum + outcome.weight, 0);

export function createDeliveryGenerator({
  seed,
  random = createSeededRandom(seed),
} = {}) {
  return {
    next(state) {
      let selection = random() * totalWeight;
      const outcome = outcomes.find((candidate) => {
        selection -= candidate.weight;
        return selection < 0;
      });
      if (!outcome.wicket) return structuredClone(outcome.delivery);
      const wicketTypes = ['bowled', 'caught', 'lbw', 'runOut', 'stumped'];
      return {
        batterRuns: 0,
        wicket: {
          type: wicketTypes[Math.floor(random() * wicketTypes.length)],
          playerId: state.strikerId,
        },
      };
    },
  };
}
