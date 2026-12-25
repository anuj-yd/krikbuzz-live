import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    _id: String,
    matchId: { type: mongoose.Schema.Types.ObjectId, required: true },
    cycleId: { type: mongoose.Schema.Types.ObjectId, required: true },
    seq: { type: Number, required: true },
    innings: Number,
    kind: {
      type: String,
      enum: ['commentary', 'innings_summary'],
      required: true,
    },
    status: { type: String, enum: ['generated', 'fallback'], required: true },
    text: String,
    highlights: [String],
  },
  { timestamps: true },
);
schema.index({ matchId: 1, kind: 1, seq: 1 });
export const AiArtifact = mongoose.model('AiArtifact', schema);
