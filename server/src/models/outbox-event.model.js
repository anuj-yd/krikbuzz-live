import mongoose from 'mongoose';

const outboxEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    aggregateType: { type: String, required: true },
    aggregateId: { type: String, required: true },
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
    },
    cycleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MatchCycle',
      required: true,
    },
    seq: { type: Number, required: true },
    schemaVersion: { type: Number, default: 1 },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'published', 'dead'],
      default: 'pending',
    },
    attempts: { type: Number, min: 0, default: 0 },
    claim: String,
    aiEnqueuedAt: Date,
    availableAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
outboxEventSchema.index({ type: 1, status: 1, aiEnqueuedAt: 1, _id: 1 });

outboxEventSchema.index(
  { status: 1, availableAt: 1 },
  { name: 'outbox_claim' },
);

export const OutboxEvent =
  mongoose.models.OutboxEvent ??
  mongoose.model('OutboxEvent', outboxEventSchema);
