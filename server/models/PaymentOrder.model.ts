import mongoose, { Schema } from 'mongoose';

const PaymentOrderSchema = new Schema(
  {
    orderRef: { type: String, required: true, unique: true, uppercase: true, index: true },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    organizationName: { type: String, required: true, trim: true },
    requestedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByEmail: { type: String, required: true, lowercase: true, trim: true },
    packageTier: { type: String, required: true },
    creditsToGrant: { type: Number, required: true, default: 0 },
    grantsUnlimited: { type: Boolean, default: false },
    amountUsd: { type: Number, required: true },
    amountPkr: { type: Number, required: true },
    gateway: { type: String, enum: ['paddle', 'razorpay', 'local'], required: true },
    status: {
      type: String,
      enum: ['Created', 'Pending Verification', 'Verified', 'Rejected'],
      default: 'Created',
      index: true,
    },
    paddleTransactionId: { type: String, default: '', index: true },
    razorpayOrderId: { type: String, default: '', index: true },
    razorpayPaymentId: { type: String, default: '' },
    razorpaySignature: { type: String, default: '' },
    localMethodId: { type: String, default: '' },
    walletRequestId: { type: String, default: '' },
    localProvider: { type: String, default: '' },
    localAccountTitle: { type: String, default: '' },
    localAccountNumber: { type: String, default: '' },
    senderName: { type: String, default: '', trim: true },
    senderAccount: { type: String, default: '', trim: true },
    transactionId: { type: String, default: '', trim: true, index: true },
    receiptNotes: { type: String, default: '', trim: true },
    receiptImageDataUrl: { type: String, default: '' },
    adminNote: { type: String, default: '', trim: true },
    verifiedByEmail: { type: String, default: '' },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const PaymentOrder =
  mongoose.models.PaymentOrder || mongoose.model('PaymentOrder', PaymentOrderSchema);
