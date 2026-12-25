import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { applyDelivery, determineMatchResult } from '../cricket/engine.js';
import { createInningsState } from '../cricket/demo-match.js';
import { AppError } from '../utils/app-error.js';

function plain(value) {
  return typeof value?.toObject === 'function'
    ? value.toObject()
    : structuredClone(value);
}

function player(team, playerId) {
  const found = team.players.find(
    (candidate) => candidate.playerId === playerId,
  );
  if (!found)
    throw new Error(`Player ${playerId} is not in team ${team.teamId}`);
  return { id: found.playerId, name: found.name };
}

function teamMap(teams) {
  return Object.fromEntries(teams.map((team) => [team.teamId, team]));
}

function isRetryable(error) {
  return (
    error?.name === 'VersionError' ||
    error?.hasErrorLabel?.('TransientTransactionError')
  );
}

export function createDeliveryService({
  MatchModel,
  MatchCycleModel,
  InningsModel,
  BallModel,
  OverModel,
  OutboxEventModel,
  hooks = {},
}) {
  async function commitDelivery({
    publicId,
    delivery,
    fence,
    occurredAt = new Date(),
  }) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const session = await mongoose.startSession();
      try {
        let committedBall;
        await session.withTransaction(async () => {
          const match = await MatchModel.findOne({ publicId })
            .session(session)
            .exec();
          if (!match)
            throw new AppError('Match was not found', {
              statusCode: 404,
              code: 'MATCH_NOT_FOUND',
            });
          if (!Number.isInteger(fence) || match.simulatorFence !== fence) {
            throw new AppError('Simulation lease is stale', {
              statusCode: 409,
              code: 'STALE_SIMULATOR_FENCE',
            });
          }

          const teams = teamMap(match.teams.map((team) => plain(team)));
          const state = plain(match.currentInnings);
          const overNumber = Math.floor(state.legalBalls / 6);
          const extraType = delivery.extraType ?? 'none';
          const willCompleteOver =
            !['wide', 'noBall'].includes(extraType) &&
            state.legalBalls % 6 === 5;
          const bowlingTeam = teams[state.bowlingTeamId];
          const nextBowlerId = willCompleteOver
            ? bowlingTeam.players[8 + ((overNumber + 1) % 3)].playerId
            : undefined;
          const transition = applyDelivery(state, {
            ...delivery,
            nextBowlerId,
          });
          const seq = match.nextSeq;
          const existingOver = await OverModel.findOne({
            matchId: match._id,
            cycleNumber: match.currentCycleNumber,
            innings: state.inningsNumber,
            number: overNumber,
          })
            .session(session)
            .exec();
          const over =
            existingOver ??
            new OverModel({
              matchId: match._id,
              cycleId: match.currentCycleId,
              cycleNumber: match.currentCycleNumber,
              innings: state.inningsNumber,
              number: overNumber,
              firstSeq: seq,
              startedAt: occurredAt,
            });
          over.deliveries += 1;
          over.legalBalls += transition.delivery.isLegal ? 1 : 0;
          over.runs += transition.delivery.totalRuns;
          over.wickets += transition.delivery.wicket ? 1 : 0;
          over.lastSeq = seq;
          if (transition.overCompleted || transition.inningsCompleted) {
            over.status = 'completed';
            over.completedAt = occurredAt;
            over.settlementPending = true;
            over.endsInnings = transition.inningsCompleted;
          }
          await over.save({ session });

          const battingTeam = teams[state.battingTeamId];
          const ballId = new mongoose.Types.ObjectId();
          const ballDocument = {
            _id: ballId,
            matchId: match._id,
            cycleId: match.currentCycleId,
            cycleNumber: match.currentCycleNumber,
            innings: state.inningsNumber,
            over: overNumber,
            delivery: over.deliveries,
            seq,
            batter: player(battingTeam, transition.strikerAtStart),
            nonStriker: player(battingTeam, state.nonStrikerId),
            bowler: player(bowlingTeam, transition.bowlerId),
            runs: {
              batter: transition.delivery.batterRuns,
              extras: transition.delivery.extraRuns,
              total: transition.delivery.totalRuns,
            },
            extras: {
              type: transition.delivery.extraType,
              runs: transition.delivery.extraRuns,
            },
            wicket: transition.delivery.wicket,
            isLegal: transition.delivery.isLegal,
            score: transition.score,
            occurredAt,
          };
          const [storedBall] = await BallModel.create([ballDocument], {
            session,
          });
          await hooks.afterBallInserted?.({
            match,
            ball: ballDocument,
            session,
          });

          match.nextSeq = seq + 1;
          match.lastCommittedSeq = seq;
          await InningsModel.updateOne(
            {
              matchId: match._id,
              cycleNumber: match.currentCycleNumber,
              number: state.inningsNumber,
            },
            { $set: { state: transition.state } },
            { session },
          );

          if (!transition.inningsCompleted) {
            match.currentInnings = transition.state;
          } else if (state.inningsNumber === 1) {
            match.firstInnings = transition.state;
            const secondState = createInningsState({
              inningsNumber: 2,
              battingTeam: teams[state.bowlingTeamId],
              bowlingTeam: teams[state.battingTeamId],
              target: transition.state.runs + 1,
            });
            match.currentInnings = secondState;
            await MatchCycleModel.updateOne(
              { _id: match.currentCycleId },
              { $set: { firstInnings: transition.state } },
              { session },
            );
            await InningsModel.create(
              [
                {
                  matchId: match._id,
                  cycleId: match.currentCycleId,
                  cycleNumber: match.currentCycleNumber,
                  number: 2,
                  state: secondState,
                },
              ],
              { session },
            );
          } else {
            const result = determineMatchResult(
              plain(match.firstInnings),
              transition.state,
              teams,
            );
            const completedCycleId = match.currentCycleId;
            await MatchCycleModel.updateOne(
              { _id: completedCycleId },
              {
                $set: {
                  status: 'completed',
                  secondInnings: transition.state,
                  result,
                  completedAt: occurredAt,
                },
              },
              { session },
            );
            const newCycleId = new mongoose.Types.ObjectId();
            const newCycleNumber = match.currentCycleNumber + 1;
            const firstState = createInningsState({
              inningsNumber: 1,
              battingTeam: teams[match.teams[0].teamId],
              bowlingTeam: teams[match.teams[1].teamId],
            });
            await MatchCycleModel.create(
              [
                {
                  _id: newCycleId,
                  matchId: match._id,
                  cycleNumber: newCycleNumber,
                  status: 'live',
                  startedAt: occurredAt,
                },
              ],
              { session },
            );
            await InningsModel.create(
              [
                {
                  matchId: match._id,
                  cycleId: newCycleId,
                  cycleNumber: newCycleNumber,
                  number: 1,
                  state: firstState,
                },
              ],
              { session },
            );
            match.currentCycleId = newCycleId;
            match.currentCycleNumber = newCycleNumber;
            match.currentInnings = firstState;
            match.firstInnings = null;
            match.lastResult = result;
          }

          await match.save({ session });
          const publicBall = {
            type: 'ball',
            inningsEnded: transition.inningsCompleted,
            createdAt: storedBall.createdAt,
            ...ballDocument,
            _id: ballId.toString(),
            matchId: publicId,
            cycleId: ballDocument.cycleId.toString(),
          };
          await OutboxEventModel.create(
            [
              {
                eventId: randomUUID(),
                type: 'ball.persisted',
                aggregateType: 'ball',
                aggregateId: ballId.toString(),
                matchId: match._id,
                cycleId: ballDocument.cycleId,
                seq,
                payload: publicBall,
              },
            ],
            { session },
          );
          committedBall = publicBall;
        });
        return committedBall;
      } catch (error) {
        if (attempt < 3 && isRetryable(error)) continue;
        throw error;
      } finally {
        await session.endSession();
      }
    }
    throw new Error('Delivery transaction retry limit exceeded');
  }

  return { commitDelivery };
}
