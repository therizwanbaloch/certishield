export type UserRole =
  | 'System Administrator'
  | 'Organization Administrator'
  | 'Certificate Operator';

export type OrgStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';

export type PackageTierId =
  | 'Starter 20'
  | 'Starter 50'
  | 'Growth 100'
  | 'Scale 500'
  | 'Enterprise Unlimited'
  | 'Enterprise 1000+';

export interface PackageTier {
  id: PackageTierId;
  name: string;
  targetAudience: string;
  quota: number;
  isUnlimited: boolean;
  priceMonthly: number;
  pricePkr: number;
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
  isUnlimited?: boolean;
  pendingRequestedTier?: string;
  partnerApiKeyPrefix?: string;
  createdAt: string;
}

export type LocalProvider = string;

export interface LocalPaymentMethod {
  methodId: string;
  provider: LocalProvider;
  accountTitle: string;
  accountNumber: string;
  bankName: string;
  instructions: string;
  isActive: boolean;
  qrPayload: string;
  customQrDataUrl?: string;
  qrDataUrl: string;
}

export interface WalletRequest {
  _id: string;
  organizationId: string;
  organizationName: string;
  requestedByEmail: string;
  requestedWalletName: string;
  packageTier: string;
  userMessage: string;
  status: 'Pending' | 'Allowed' | 'Declined';
  adminAccountTitle: string;
  adminAccountNumber: string;
  adminBankName: string;
  adminInstructions: string;
  qrPayload: string;
  customQrDataUrl?: string;
  qrDataUrl: string;
  publishedPublicly: boolean;
  adminNote: string;
  respondedByEmail: string;
  respondedAt: string | null;
  createdAt: string;
}

export interface PublicPaymentMethodsResponse {
  paddleEnabled: boolean;
  paddleConfigured: boolean;
  localTransfersEnabled: boolean;
  localProviderLabels: string[];
}

export interface OrgCheckoutMethodsResponse {
  paddleEnabled: boolean;
  paddleConfigured: boolean;
  paddleEnvironment: 'sandbox' | 'production';
  paddleClientToken: string;
  adminContactEmail: string;
  localMethods: LocalPaymentMethod[];
}

export interface AdminPaymentSettingsResponse {
  adminContactEmail: string;
  paddleEnabled: boolean;
  paddleConfigured: boolean;
  paddleEnvironment: 'sandbox' | 'production';
  cloudinaryConfigured?: boolean;
  localMethods: LocalPaymentMethod[];
}

export interface PaymentOrder {
  _id: string;
  orderRef: string;
  organizationId: string;
  organizationName: string;
  requestedByEmail: string;
  packageTier: PackageTierId;
  creditsToGrant: number;
  grantsUnlimited: boolean;
  amountUsd: number;
  amountPkr: number;
  gateway: 'paddle' | 'local';
  status: 'Created' | 'Pending Verification' | 'Verified' | 'Rejected';
  paddleTransactionId?: string;
  localMethodId?: string;
  walletRequestId?: string;
  localProvider?: string;
  localAccountTitle?: string;
  localAccountNumber?: string;
  senderName?: string;
  senderAccount?: string;
  transactionId?: string;
  receiptNotes?: string;
  receiptImageDataUrl?: string;
  adminNote?: string;
  verifiedByEmail?: string;
  verifiedAt?: string | null;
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
