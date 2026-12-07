import mongoose, { Schema } from 'mongoose';

const WalletRequestSchema = new Schema(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    organizationName: { type: String, required: true, trim: true },
    requestedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByEmail: { type: String, required: true, lowercase: true, trim: true },
    requestedWalletName: { type: String, required: true, trim: true },
    packageTier: { type: String, default: '', trim: true },
    userMessage: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['Pending', 'Allowed', 'Declined'],
      default: 'Pending',
      index: true,
    },
    adminAccountTitle: { type: String, default: '', trim: true },
    adminAccountNumber: { type: String, default: '', trim: true },
    adminBankName: { type: String, default: '', trim: true },
    adminInstructions: { type: String, default: '', trim: true },
    qrPayload: { type: String, default: '' },
    customQrDataUrl: { type: String, default: '' },
    publishedPublicly: { type: Boolean, default: false },
    adminNote: { type: String, default: '', trim: true },
    respondedByEmail: { type: String, default: '', trim: true },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const WalletRequest =
  mongoose.models.WalletRequest || mongoose.model('WalletRequest', WalletRequestSchema);
