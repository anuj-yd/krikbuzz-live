import { AppError } from '../utils/app-error.js';
import { deliveryLines } from './ai-grounding.js';
import { AiArtifact } from '../models/ai-artifact.model.js';
import { Over } from '../models/over.model.js';
import { currentRunRate, requiredRunRate } from '../cricket/engine.js';

function scoreView(state) {
  return {
    innings: state.inningsNumber,
    battingTeamId: state.battingTeamId,
    bowlingTeamId: state.bowlingTeamId,
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: `${Math.floor(state.legalBalls / 6)}.${state.legalBalls % 6}`,
    target: state.target,
    runRate: currentRunRate(state.runs, state.legalBalls),
    requiredRunRate:
      state.target == null
        ? null
        : requiredRunRate(state.target, state.runs, state.legalBalls),
    strikerId: state.strikerId,
    nonStrikerId: state.nonStrikerId,
    currentBowlerId: state.currentBowlerId,
    batters: state.batters,
    bowlers: state.bowlers,
  };
}

function matchView(match) {
  return {
    id: match.publicId,
    name: match.name,
    format: match.format,
    simulated: match.simulated,
    teams: match.teams,
    status: match.status,
    cycleNumber: match.currentCycleNumber,
    cycleId: match.currentCycleId.toString(),
    score: scoreView(match.currentInnings),
    lastSeq: match.lastCommittedSeq,
    lastResult: match.lastResult,
  };
}

function ballView(ball, publicId) {
  return {
    type: 'ball',
    id: ball._id.toString(),
    matchId: publicId,
    cycleId: ball.cycleId.toString(),
    cycleNumber: ball.cycleNumber,
    innings: ball.innings,
    over: ball.over,
    delivery: ball.delivery,
    seq: ball.seq,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    wicket: ball.wicket,
    isLegal: ball.isLegal,
    score: ball.score,
    occurredAt: ball.occurredAt,
    createdAt: ball.createdAt,
  };
}

export function createMatchService({ matchRepository }) {
  return {
    async list() {
      return (await matchRepository.list()).map(matchView);
    },
    async get(publicId) {
      const match = await matchRepository.findByPublicId(publicId);
      if (!match)
        throw new AppError('Match was not found', {
          statusCode: 404,
          code: 'MATCH_NOT_FOUND',
        });
      const snapshot = matchView(match.toObject());
      const over = Math.floor(match.currentInnings.legalBalls / 6);
      const started = await Over.exists({
        matchId: match._id,
        cycleId: match.currentCycleId,
        innings: snapshot.score.innings,
        number: over,
        firstSeq: { $lte: snapshot.lastSeq },
      });
      const number = over + (started ? 2 : 1);
      const summaries = await AiArtifact.find({
        matchId: match._id,
        kind: 'innings_summary',
        seq: { $lte: snapshot.lastSeq },
      })
        .sort({ seq: -1 })
        .limit(2)
        .select('cycleId innings highlights status seq')
        .lean();
      return {
        ...snapshot,
        predictionWindow: {
          innings: snapshot.score.innings,
          over: number <= 20 ? number : null,
          open:
            snapshot.status === 'live' &&
            match.currentInnings.status === 'live' &&
            number <= 20,
        },
        scorecards: [match.firstInnings, match.currentInnings]
          .filter(Boolean)
          .map(scoreView),
        summaries,
      };
    },
    async ballsSince(publicId, since) {
      const match = await matchRepository.findByPublicId(publicId);
      if (!match)
        throw new AppError('Match was not found', {
          statusCode: 404,
          code: 'MATCH_NOT_FOUND',
        });
      const balls = await matchRepository.findBallsSince(match._id, since);
      if (!balls.length) return [];
      const artifacts = await AiArtifact.find({
        matchId: match._id,
        kind: 'commentary',
        seq: { $gt: since, $lte: balls.at(-1).seq },
      })
        .select('seq text')
        .lean();
      const lines = new Map(artifacts.map(({ seq, text }) => [seq, text]));
      return balls.map((ball) => ({
        ...ballView(ball, publicId),
        commentary: lines.get(ball.seq) ?? deliveryLines(ball)[0],
      }));
    },
  };
}
