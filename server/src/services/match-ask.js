import mongoose from 'mongoose';
import { Match } from '../models/match.model.js';
import { Ball } from '../models/ball.model.js';
import { Over } from '../models/over.model.js';
import {
  currentRunRate,
  formatOvers,
  requiredRunRate,
} from '../cricket/engine.js';
import { groundedText, unavailableAnswer } from './ai-grounding.js';
import { AppError } from '../utils/app-error.js';

const intents = [
  ['score', /^(what is (the )?(current )?)?(current )?score$/i],
  ['topScorer', /^(who is (the )?)?top scorer$/i],
  [
    'wickets',
    /^(who is (the )?)?(leading wicket taker|top wicket taker|most wickets)$/i,
  ],
  ['requiredRate', /^(what is (the )?)?required run rate$/i],
  ['runRate', /^(what is (the )?)?(current )?run rate$/i],
  [
    'recent',
    /^(show (me )?(the )?)?(recent deliveries|last (five|5) (balls|deliveries))$/i,
  ],
  ['lastWicket', /^(what was (the )?|show (me )?(the )?)?last wicket$/i],
  [
    'boundaries',
    /^(how many |show (me )?(the )?)?boundaries( have been hit)?$/i,
  ],
  ['highestOver', /^(what (is|was) (the )?)?highest[- ]scoring over$/i],
  ['partnership', /^(what is (the )?)?(current )?partnership$/i],
  ['result', /^(what (is|was) (the )?)?((last )?match result|who won)$/i],
];

export function identifyIntent(question) {
  const normalized = question
    .trim()
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return intents.find(([, pattern]) => pattern.test(normalized))?.[0];
}

function leader(stats, field) {
  return Object.values(stats).sort(
    (a, b) => b[field] - a[field] || a.playerId.localeCompare(b.playerId),
  )[0];
}

const formatters = {
  score: ({ state, name }) =>
    `${name(state.battingTeamId)} are ${state.runs}/${state.wickets} after ${formatOvers(state.legalBalls)} overs.`,
  topScorer: ({ state, name }) => {
    const top = leader(state.batters, 'runs');
    return top?.runs
      ? `${name(top.playerId)} leads this innings with ${top.runs} runs.`
      : 'Nobody has scored a run in this innings yet.';
  },
  wickets: ({ state, name }) => {
    const top = leader(state.bowlers, 'wickets');
    return top?.wickets
      ? `${name(top.playerId)} leads this innings with ${top.wickets} wickets.`
      : 'No bowler has taken a wicket in this innings yet.';
  },
  runRate: ({ state }) =>
    `The current run rate is ${currentRunRate(state.runs, state.legalBalls).toFixed(2)} runs per over.`,
  requiredRate: ({ state }) =>
    state.target
      ? `The required run rate is ${requiredRunRate(state.target, state.runs, state.legalBalls).toFixed(2)} runs per over.`
      : 'There is no chase target in this innings.',
  boundaries: ({ state }) => {
    const batters = Object.values(state.batters);
    return `This innings has ${batters.reduce((total, batter) => total + batter.fours, 0)} fours and ${batters.reduce((total, batter) => total + batter.sixes, 0)} sixes.`;
  },
  recent: async ({ filter, session }) => {
    const balls = await Ball.find(filter)
      .sort({ seq: -1 })
      .limit(5)
      .session(session)
      .lean();
    return balls.length
      ? `Recent deliveries, oldest first: ${balls
          .reverse()
          .map(
            (ball) =>
              `#${ball.seq}: ${ball.runs.total} runs${ball.wicket ? ', wicket' : ''}`,
          )
          .join('; ')}.`
      : 'No deliveries have been recorded in this innings yet.';
  },
  lastWicket: async ({ lastWicket, name }) => {
    const ball = await lastWicket();
    return ball
      ? `${name(ball.wicket.playerId)} was dismissed ${ball.wicket.type} at ${ball.score.runs}/${ball.score.wickets}.`
      : 'No wicket has fallen in this innings yet.';
  },
  partnership: async ({ state, lastWicket, name }) => {
    const ball = await lastWicket();
    return `${name(state.strikerId)} and ${name(state.nonStrikerId)} have added ${state.runs - (ball?.score.runs ?? 0)} runs together.`;
  },
  highestOver: async ({ match, state, session }) => {
    const over = await Over.findOne({
      matchId: match._id,
      cycleId: match.currentCycleId,
      innings: state.inningsNumber,
      legalBalls: 6,
    })
      .sort({ runs: -1, number: 1 })
      .session(session)
      .lean();
    return over
      ? `Over ${over.number + 1} is the highest-scoring completed over of this innings with ${over.runs} runs.`
      : 'No over has been completed in this innings yet.';
  },
  result: ({ match }) =>
    match.lastResult
      ? `Last completed match: ${match.lastResult.text}.`
      : unavailableAnswer,
};

export function createMatchAsk({ client, model }) {
  return async (publicId, question) => {
    const intent = identifyIntent(question);
    const facts = await mongoose.connection.transaction(
      async (session) => {
        const match = await Match.findOne({ publicId }).session(session).lean();
        if (!match)
          throw new AppError('Match not found', {
            statusCode: 404,
            code: 'MATCH_NOT_FOUND',
          });
        if (!intent) return null;
        const state = match.currentInnings;
        const names = new Map(
          match.teams.flatMap((team) => [
            [team.teamId, team.name],
            ...team.players.map((player) => [player.playerId, player.name]),
          ]),
        );
        const filter = {
          matchId: match._id,
          cycleId: match.currentCycleId,
          innings: state.inningsNumber,
          seq: { $lte: match.lastCommittedSeq },
        };
        const answer = await formatters[intent]({
          match,
          state,
          filter,
          session,
          name: (id) => names.get(id) ?? 'Unknown player',
          lastWicket: () =>
            Ball.findOne({ ...filter, wicket: { $ne: null } })
              .sort({ seq: -1 })
              .session(session)
              .lean(),
        });
        return {
          answer,
          asOfSeq: match.lastCommittedSeq,
          cycleId: String(match.currentCycleId),
          innings: state.inningsNumber,
        };
      },
      { readConcern: { level: 'snapshot' } },
    );
    if (!facts || facts.answer === unavailableAnswer)
      return { answer: unavailableAnswer };
    try {
      const answer = await groundedText({
        client,
        model,
        facts,
        candidates: [
          facts.answer,
          `As of delivery #${facts.asOfSeq}, ${facts.answer}`,
        ].filter((line) => line.length <= 400),
        instruction:
          'Answer only using the authoritative facts supplied by the cricket statistics service.',
        tokenLimit: 160,
      });
      return { answer };
    } catch {
      return { answer: facts.answer };
    }
  };
}
