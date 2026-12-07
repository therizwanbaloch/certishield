import mongoose, { Schema } from 'mongoose';

const LocalPaymentMethodSchema = new Schema(
  {
    methodId: { type: String, required: true, trim: true },
    provider: {
      type: String,
      trim: true,
      required: true,
    },
    accountTitle: { type: String, required: true, trim: true },
    accountNumber: { type: String, required: true, trim: true },
    bankName: { type: String, default: '', trim: true },
    instructions: { type: String, default: '', trim: true },
    qrPayload: { type: String, default: '' },
    customQrDataUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const PaymentSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    adminContactEmail: { type: String, default: '', lowercase: true, trim: true },
    paddleEnabled: { type: Boolean, default: true },
    razorpayEnabled: { type: Boolean, default: true },
    localMethods: { type: [LocalPaymentMethodSchema], default: [] },
  },
  { timestamps: true }
);

export const PaymentSettings =
  mongoose.models.PaymentSettings || mongoose.model('PaymentSettings', PaymentSettingsSchema);
