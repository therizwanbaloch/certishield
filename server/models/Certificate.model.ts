import mongoose, { Schema } from 'mongoose';

const CorrectionEntrySchema = new Schema(
  {
    editedAt: { type: Date, default: Date.now },
    editedByEmail: { type: String, required: true },
    reason: { type: String, required: true },
    before: { type: Schema.Types.Mixed, required: true },
    after: { type: Schema.Types.Mixed, required: true },
  },
  { _id: false }
);

const CertificateSchema = new Schema(
  {
    certificateId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    publicToken: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    organizationName: { type: String, required: true },
    holderName: { type: String, required: true, trim: true },
    holderEmail: { type: String, default: '', lowercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'Course Completion',
        'Professional Certification',
        'Academic Degree',
        'Compliance Audit',
        'Workshop',
      ],
      default: 'Professional Certification',
    },
    description: { type: String, default: '' },
    issueDate: { type: Date, required: true },
    completionDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ['Valid', 'Revoked'],
      default: 'Valid',
      index: true,
    },
    revokedAt: { type: Date, default: null },
    revocationReason: { type: String, default: '' },
    revokedByEmail: { type: String, default: '' },
    issuedByEmail: { type: String, required: true },
    documentHash: { type: String, required: true },
    correctionHistory: { type: [CorrectionEntrySchema], default: [] },
  },
  { timestamps: true }
);

export const Certificate =
  mongoose.models.Certificate || mongoose.model('Certificate', CertificateSchema);
