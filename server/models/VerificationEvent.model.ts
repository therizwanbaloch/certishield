import mongoose, { Schema } from 'mongoose';

const VerificationEventSchema = new Schema(
  {
    certificateId: { type: String, default: '' },
    publicTokenUsed: { type: Boolean, default: false },
    lookupMethod: { type: String, enum: ['qr_token', 'manual_id'], required: true },
    resultStatus: {
      type: String,
      enum: ['Valid', 'Revoked', 'Expired', 'Invalid / Not Found'],
      required: true,
      index: true,
    },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    responseTimeMs: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const VerificationEvent =
  mongoose.models.VerificationEvent ||
  mongoose.model('VerificationEvent', VerificationEventSchema);
