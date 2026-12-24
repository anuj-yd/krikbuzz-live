import mongoose from 'mongoose';

export const buckets = ['0-5', '6-10', '11+'];
const id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema(
  {
    userId: { type: id, required: true },
    matchId: { type: id, required: true },
    cycleId: { type: id, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, min: 1, max: 20, required: true },
    bucket: { type: String, enum: buckets, required: true },
    status: {
      type: String,
      enum: ['pending', 'settled', 'void'],
      default: 'pending',
    },
    points: { type: Number, default: 0 },
    actualBucket: { type: String, enum: buckets },
  },
  { timestamps: true },
);
schema.index(
  { userId: 1, matchId: 1, cycleId: 1, innings: 1, over: 1 },
  { unique: true },
);
schema.index({ matchId: 1, cycleId: 1, innings: 1, status: 1, over: 1 });
export const Prediction = mongoose.model('Prediction', schema);
