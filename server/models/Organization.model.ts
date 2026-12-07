import mongoose, { Schema } from 'mongoose';

const OrganizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    domain: { type: String, required: true, lowercase: true, trim: true },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    website: { type: String, default: '' },
    country: { type: String, default: '' },
    registrationNumber: { type: String, default: '' },
    description: { type: String, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Suspended'],
      default: 'Pending',
      index: true,
    },
    rejectionReason: { type: String, default: '' },
    packageTier: {
      type: String,
      enum: [
        'Starter 20',
        'Starter 50',
        'Growth 100',
        'Scale 500',
        'Enterprise Unlimited',
        'Enterprise 1000+',
      ],
      default: 'Starter 20',
    },
    certificateQuota: { type: Number, default: 20 },
    certificatesUsed: { type: Number, default: 0 },
    isUnlimited: { type: Boolean, default: false },
    pendingRequestedTier: { type: String, default: '' },
    partnerApiKeyHash: { type: String, default: '' },
    partnerApiKeyPrefix: { type: String, default: '' },
  },
  { timestamps: true }
);

export const Organization =
  mongoose.models.Organization || mongoose.model('Organization', OrganizationSchema);
