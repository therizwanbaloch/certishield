import mongoose, { Schema } from 'mongoose';

const SecurityLockoutSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    scope: { type: String, enum: ['login', 'system_reset'], required: true, index: true },
    count: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

SecurityLockoutSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SecurityLockout =
  mongoose.models.SecurityLockout || mongoose.model('SecurityLockout', SecurityLockoutSchema);
