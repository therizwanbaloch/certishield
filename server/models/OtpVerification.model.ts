import mongoose, { Schema } from 'mongoose';

const OtpVerificationSchema = new Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    purpose: {
      type: String,
      enum: ['register', 'password_reset', 'system_reset'],
      required: true,
    },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    verified: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const OtpVerification =
  mongoose.models.OtpVerification || mongoose.model('OtpVerification', OtpVerificationSchema);
