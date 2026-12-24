import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Prediction, buckets } from '../models/prediction.model.js';
import { Match } from '../models/match.model.js';
import { MatchCycle } from '../models/match-cycle.model.js';
import { Over } from '../models/over.model.js';
import { OutboxEvent } from '../models/outbox-event.model.js';
import { bucketForRuns } from '../cricket/engine.js';
import { AppError } from '../utils/app-error.js';

export function predictionPoints(predicted, actual) {
  return [10, 3, 0][
    Math.abs(buckets.indexOf(predicted) - buckets.indexOf(actual))
  ];
}

async function lookupMatch(publicId, session) {
  const match = await Match.findOne({ publicId })
    .session(session ?? null)
    .lean();
  if (!match)
    throw new AppError('Match not found', {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  return match;
}

export async function submitPrediction(publicId, userId, input) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const match = await lookupMatch(publicId, session);
      const state = match.currentInnings;
      const current = Math.floor(state.legalBalls / 6);
      const started = await Over.exists({
        matchId: match._id,
        cycleId: match.currentCycleId,
        innings: state.inningsNumber,
        number: current,
      }).session(session);
      const eligible = current + (started ? 2 : 1);
      if (
        match.status !== 'live' ||
        state.status !== 'live' ||
        (input.expectedCycleId &&
          input.expectedCycleId !== String(match.currentCycleId)) ||
        input.innings !== state.inningsNumber ||
        input.over !== eligible
      ) {
        throw new AppError(
          'Prediction window is closed or the over is ineligible',
          { statusCode: 409, code: 'PREDICTION_LOCKED' },
        );
      }
      // Delivery and cycle rollover also write this exact match document.
      await Match.updateOne(
        { _id: match._id },
        { $inc: { predictionRevision: 1 } },
        { session },
      );
      const [prediction] = await Prediction.create(
        [
          {
            userId,
            matchId: match._id,
            cycleId: match.currentCycleId,
            innings: input.innings,
            over: input.over,
            bucket: input.bucket,
          },
        ],
        { session },
      );
      return prediction;
    });
  } catch (error) {
    if (error.code === 11000)
      throw new AppError('Prediction already exists', {
        statusCode: 409,
        code: 'PREDICTION_EXISTS',
      });
    throw error;
  }
}

export async function leaderboard(publicId, historicalCycleId) {
  const match = await lookupMatch(publicId);
  const cycleId = historicalCycleId
    ? new mongoose.Types.ObjectId(historicalCycleId)
    : match.currentCycleId;
  if (
    historicalCycleId &&
    !(await MatchCycle.exists({ _id: cycleId, matchId: match._id }))
  ) {
    throw new AppError('Cycle not found', {
      statusCode: 404,
      code: 'CYCLE_NOT_FOUND',
    });
  }
  const rows = await Prediction.aggregate([
    { $match: { matchId: match._id, cycleId, status: 'settled' } },
    {
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        predictionsCount: { $sum: 1 },
        correctPredictions: {
          $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
        },
      },
    },
    { $sort: { points: -1, correctPredictions: -1, _id: 1 } },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user',
        pipeline: [{ $project: { name: 1 } }],
      },
    },
  ]);
  return {
    cycleId,
    entries: rows.map(({ _id, user, ...stats }, index) => ({
      rank: index + 1,
      userId: _id,
      name: user[0]?.name ?? 'Former fan',
      ...stats,
    })),
  };
}

export async function predictionHistory(publicId, userId) {
  const match = await lookupMatch(publicId);
  return Prediction.find({ matchId: match._id, userId })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
}

export async function settleOver(overId) {
  return mongoose.connection.transaction(async (session) => {
    const over = await Over.findOneAndUpdate(
      { _id: overId, settlementPending: true, status: 'completed' },
      { $set: { settlementPending: false } },
      { session, returnDocument: 'after' },
    ).lean();
    if (!over) return false;
    const match = await Match.findById(over.matchId).session(session).lean();
    const filter = {
      matchId: over.matchId,
      cycleId: over.cycleId,
      innings: over.innings,
      status: 'pending',
    };
    const number = over.number + 1;
    const actual = bucketForRuns(over.runs);
    let changed = 0;
    if (over.legalBalls === 6) {
      for (const bucket of buckets) {
        const result = await Prediction.updateMany(
          { ...filter, over: number, bucket },
          {
            $set: {
              status: 'settled',
              actualBucket: actual,
              points: predictionPoints(bucket, actual),
            },
          },
          { session },
        );
        changed += result.modifiedCount;
      }
    }
    if (over.endsInnings) {
      const result = await Prediction.updateMany(
        { ...filter, over: { $gte: number } },
        { $set: { status: 'void' } },
        { session },
      );
      changed += result.modifiedCount;
    }
    if (changed)
      await OutboxEvent.create(
        [
          {
            eventId: randomUUID(),
            type: 'leaderboard.updated',
            aggregateType: 'over',
            aggregateId: String(over._id),
            matchId: over.matchId,
            cycleId: over.cycleId,
            seq: over.lastSeq,
            payload: {
              type: 'leaderboard',
              matchId: match.publicId,
              cycleId: String(over.cycleId),
              over: number,
              innings: over.innings,
            },
          },
        ],
        { session },
      );
    return true;
  });
}

export function startSettlementWorker(logger) {
  let running;
  const timer = setInterval(() => {
    if (running) return;
    running = (async () => {
      const pending = await Over.find({ settlementPending: true })
        .select('_id')
        .sort({ _id: 1 })
        .limit(20)
        .lean();
      for (const over of pending) await settleOver(over._id);
    })()
      .catch((err) => logger.error({ err }, 'Prediction settlement failed'))
      .finally(() => {
        running = undefined;
      });
  }, 250);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
