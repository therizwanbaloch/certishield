import mongoose, { Schema } from 'mongoose';

const DisputeReportSchema = new Schema(
  {
    certificateId: { type: String, required: true, uppercase: true, trim: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    reporterName: { type: String, required: true, trim: true },
    reporterEmail: { type: String, required: true, lowercase: true, trim: true },
    category: {
      type: String,
      enum: [
        'Incorrect Holder Name',
        'Wrong Date / Credential',
        'Suspected Forgery',
        'Unauthorized Issuer',
        'Other',
      ],
      required: true,
    },
    details: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Open', 'Under Review', 'Resolved', 'Dismissed'],
      default: 'Open',
      index: true,
    },
    resolutionNote: { type: String, default: '' },
  },
  { timestamps: true }
);

export const DisputeReport =
  mongoose.models.DisputeReport || mongoose.model('DisputeReport', DisputeReportSchema);
