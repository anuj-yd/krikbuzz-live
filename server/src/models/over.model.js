import mongoose from 'mongoose';

const overSchema = new mongoose.Schema(
  {
    settlementPending: { type: Boolean, default: false, index: true },
    endsInnings: { type: Boolean, default: false },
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
    cycleNumber: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    number: { type: Number, min: 0, required: true },
    status: { type: String, enum: ['live', 'completed'], default: 'live' },
    deliveries: { type: Number, min: 0, default: 0 },
    legalBalls: { type: Number, min: 0, max: 6, default: 0 },
    runs: { type: Number, min: 0, default: 0 },
    wickets: { type: Number, min: 0, default: 0 },
    firstSeq: { type: Number, default: null },
    lastSeq: { type: Number, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

overSchema.index(
  { matchId: 1, cycleNumber: 1, innings: 1, number: 1 },
  { unique: true, name: 'overs_identity_unique' },
);

export const Over = mongoose.models.Over ?? mongoose.model('Over', overSchema);
