import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
      immutable: true,
    },
    cycleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MatchCycle',
      required: true,
      immutable: true,
    },
    cycleNumber: { type: Number, required: true, immutable: true },
    innings: { type: Number, enum: [1, 2], required: true, immutable: true },
    over: { type: Number, min: 0, required: true, immutable: true },
    delivery: { type: Number, min: 1, required: true, immutable: true },
    seq: { type: Number, min: 1, required: true, immutable: true },
    batter: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    nonStriker: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    bowler: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    runs: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    extras: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    wicket: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    isLegal: { type: Boolean, required: true, immutable: true },
    score: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    occurredAt: { type: Date, required: true, immutable: true },
  },
  { timestamps: true },
);

ballSchema.index(
  { matchId: 1, seq: 1 },
  { unique: true, name: 'balls_match_seq_unique' },
);
ballSchema.index(
  { matchId: 1, seq: 1, createdAt: 1 },
  { name: 'balls_replay' },
);
ballSchema.index(
  { matchId: 1, cycleNumber: 1, innings: 1, over: 1, delivery: 1 },
  { unique: true, name: 'balls_delivery_ordinal_unique' },
);

export const Ball = mongoose.models.Ball ?? mongoose.model('Ball', ballSchema);
