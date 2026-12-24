import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Match } from '../models/match.model.js';
import { ChatMessage } from '../models/chat-message.model.js';
import { OutboxEvent } from '../models/outbox-event.model.js';
import { AppError } from '../utils/app-error.js';

async function findMatch(publicId) {
  const match = await Match.findOne({ publicId })
    .select('currentCycleId lastCommittedSeq')
    .lean();
  if (!match)
    throw new AppError('Match not found', {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  return match;
}

function serialize(message, name) {
  return {
    id: String(message._id),
    user: { id: String(message.userId), name },
    text: message.text,
    createdAt: message.createdAt,
  };
}

export function createChatService(moderate) {
  return {
    async submit(publicId, user, text) {
      const match = await findMatch(publicId);
      await moderate(text);
      return mongoose.connection.transaction(async (session) => {
        const [stored] = await ChatMessage.create(
          [
            {
              matchId: match._id,
              userId: user.id,
              text,
              moderationStatus: 'approved',
            },
          ],
          { session },
        );
        const message = serialize(stored, user.name);
        await OutboxEvent.create(
          [
            {
              eventId: randomUUID(),
              type: 'chat.approved',
              aggregateType: 'chat',
              aggregateId: message.id,
              matchId: match._id,
              cycleId: match.currentCycleId,
              seq: match.lastCommittedSeq,
              payload: { type: 'chat', matchId: publicId, message },
            },
          ],
          { session },
        );
        return message;
      });
    },
    async history(publicId, { before, limit }) {
      const match = await findMatch(publicId);
      const rows = await ChatMessage.aggregate([
        {
          $match: {
            matchId: match._id,
            moderationStatus: 'approved',
            ...(before
              ? { _id: { $lt: new mongoose.Types.ObjectId(before) } }
              : {}),
          },
        },
        { $sort: { _id: -1 } },
        { $limit: limit + 1 },
        {
          $lookup: {
            from: 'users',
            localField: 'userId',
            foreignField: '_id',
            as: 'author',
            pipeline: [{ $project: { name: 1 } }],
          },
        },
      ]);
      const hasMore = rows.length > limit;
      const messages = rows
        .slice(0, limit)
        .map((row) => serialize(row, row.author[0]?.name ?? 'Former fan'));
      return { messages, nextCursor: hasMore ? messages.at(-1).id : null };
    },
  };
}
