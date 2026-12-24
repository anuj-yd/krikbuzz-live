import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    matchId: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    text: { type: String, required: true, maxlength: 500 },
    moderationStatus: { type: String, enum: ['approved'], required: true },
  },
  { timestamps: true },
);

schema.index({ matchId: 1, moderationStatus: 1, _id: -1 });
export const ChatMessage = mongoose.model('ChatMessage', schema);
