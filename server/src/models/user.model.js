import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
      immutable: true,
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);

userSchema.index({ email: 1 }, { unique: true, name: 'users_email_unique' });

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
