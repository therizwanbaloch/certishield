import mongoose, { Schema } from 'mongoose';

const NotificationLogSchema = new Schema(
  {
    recipientEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    template: { type: String, required: true },
    subject: { type: String, required: true },
    bodySummary: { type: String, required: true },
    status: { type: String, enum: ['Delivered', 'Simulated (Dev)', 'Failed'], required: true },
    errorDetail: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const NotificationLog =
  mongoose.models.NotificationLog || mongoose.model('NotificationLog', NotificationLogSchema);
