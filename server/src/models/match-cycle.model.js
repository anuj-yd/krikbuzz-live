import mongoose from 'mongoose';

const matchCycleSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
    },
    cycleNumber: { type: Number, min: 1, required: true },
    status: { type: String, enum: ['live', 'completed'], default: 'live' },
    firstInnings: { type: mongoose.Schema.Types.Mixed, default: null },
    secondInnings: { type: mongoose.Schema.Types.Mixed, default: null },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

matchCycleSchema.index(
  { matchId: 1, cycleNumber: 1 },
  { unique: true, name: 'match_cycles_match_number_unique' },
);

export const MatchCycle =
  mongoose.models.MatchCycle ?? mongoose.model('MatchCycle', matchCycleSchema);
