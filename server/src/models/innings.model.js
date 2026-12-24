import mongoose from 'mongoose';

const inningsSchema = new mongoose.Schema(
  {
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
    number: { type: Number, enum: [1, 2], required: true },
    state: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

inningsSchema.index(
  { matchId: 1, cycleNumber: 1, number: 1 },
  { unique: true, name: 'innings_match_cycle_number_unique' },
);

export const Innings =
  mongoose.models.Innings ?? mongoose.model('Innings', inningsSchema);
