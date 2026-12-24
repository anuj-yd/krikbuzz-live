import mongoose from 'mongoose';

const playerSchema = new mongoose.Schema(
  {
    playerId: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, required: true },
  },
  { _id: false },
);

const teamSchema = new mongoose.Schema(
  {
    teamId: { type: String, required: true },
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    players: {
      type: [playerSchema],
      validate: (players) => players.length === 11,
    },
  },
  { _id: false },
);

const matchSchema = new mongoose.Schema(
  {
    predictionRevision: { type: Number, default: 0 },
    publicId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    format: { type: String, enum: ['T20'], default: 'T20' },
    simulated: { type: Boolean, default: true },
    teams: { type: [teamSchema], validate: (teams) => teams.length === 2 },
    status: { type: String, enum: ['live', 'paused'], default: 'live' },
    currentCycleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MatchCycle',
      required: true,
    },
    currentCycleNumber: { type: Number, min: 1, required: true },
    currentInnings: { type: mongoose.Schema.Types.Mixed, required: true },
    firstInnings: { type: mongoose.Schema.Types.Mixed, default: null },
    nextSeq: { type: Number, min: 1, default: 1 },
    lastCommittedSeq: { type: Number, min: 0, default: 0 },
    simulatorFence: { type: Number, min: 0, default: 0 },
    lastResult: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, optimisticConcurrency: true },
);

export const Match =
  mongoose.models.Match ?? mongoose.model('Match', matchSchema);
