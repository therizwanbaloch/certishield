export type UserRole =
  | 'System Administrator'
  | 'Organization Administrator'
  | 'Certificate Operator';

export type OrgStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';

export type PackageTierId = 'Starter 50' | 'Growth 100' | 'Scale 500' | 'Enterprise 1000+';

export interface PackageTier {
  id: PackageTierId;
  name: string;
  targetAudience: string;
  quota: number;
  priceMonthly: number;
  priceLabel: string;
  maxOperators: number | null;
  batchCsv: boolean;
  partnerApi: boolean;
  customBranding: boolean;
  supportLevel: string;
  highlights: string[];
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
  isEmailVerified?: boolean;
}

export interface Organization {
  _id: string;
  name: string;
  slug: string;
  domain: string;
  contactEmail: string;
  website: string;
  country: string;
  registrationNumber: string;
  description: string;
  status: OrgStatus;
  rejectionReason?: string;
  packageTier: PackageTierId;
  certificateQuota: number;
  certificatesUsed: number;
  partnerApiKeyPrefix?: string;
  createdAt: string;
}

export interface CorrectionEntry {
  editedAt: string;
  editedByEmail: string;
  reason: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

export interface CertificateRecord {
  _id: string;
  certificateId: string;
  publicToken: string;
  organizationId: string;
  organizationName: string;
  holderName: string;
  holderEmail?: string;
  title: string;
  type: string;
  description: string;
  issueDate: string;
  completionDate?: string | null;
  expiryDate?: string | null;
  status: 'Valid' | 'Revoked';
  effectiveStatus: 'Valid' | 'Revoked' | 'Expired';
  revokedAt?: string | null;
  revocationReason?: string;
  issuedByEmail: string;
  documentHash: string;
  correctionHistory?: CorrectionEntry[];
  createdAt: string;
}

export interface VerificationResult {
  found: boolean;
  resultStatus: 'Valid' | 'Revoked' | 'Expired' | 'Invalid / Not Found';
  lookupMethod?: 'qr_token' | 'manual_id';
  serverVerifiedAt: string;
  responseTimeMs: number;
  message?: string;
  tamperNotice: string;
  certificate?: {
    certificateId: string;
    publicToken: string;
    organizationName: string;
    organizationDomain: string;
    organizationWebsite: string;
    organizationCountry: string;
    holderName: string;
    title: string;
    type: string;
    description: string;
    issueDate: string;
    completionDate?: string | null;
    expiryDate?: string | null;
    revokedAt?: string | null;
    revocationReason?: string;
    documentHash: string;
    correctionCount: number;
  };
}

export interface AuditLogEntry {
  _id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  createdAt: string;
}

export interface DisputeReport {
  _id: string;
  certificateId: string;
  reporterName: string;
  reporterEmail: string;
  category: string;
  details: string;
  status: 'Open' | 'Under Review' | 'Resolved' | 'Dismissed';
  resolutionNote?: string;
  createdAt: string;
}

export interface NotificationLogEntry {
  _id: string;
  recipientEmail: string;
  template: string;
  subject: string;
  bodySummary: string;
  status: 'Delivered' | 'Simulated (Dev)' | 'Failed';
  createdAt: string;
}

export interface OperatorAccount {
  _id: string;
  fullName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  isEmailVerified?: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
}
