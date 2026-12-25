import { AppError } from '../utils/app-error.js';
import { deliveryLines } from './ai-grounding.js';
import { AiArtifact } from '../models/ai-artifact.model.js';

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
      return matchView(match.toObject());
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
