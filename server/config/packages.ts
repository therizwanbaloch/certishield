export type PackageTierId =
  | 'Starter 20'
  | 'Starter 50'
  | 'Growth 100'
  | 'Scale 500'
  | 'Enterprise Unlimited';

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

export const PACKAGE_TIERS: PackageTier[] = [
  {
    id: 'Starter 20',
    name: 'Starter 20',
    targetAudience: 'One-time free trial for academies and pilot programs',
    quota: 20,
    isUnlimited: false,
    priceMonthly: 0,
    pricePkr: 0,
    priceLabel: 'Free Trial',
    maxOperators: 2,
    batchCsv: false,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Standard email support',
    highlights: [
      '20 free starter certificate credits',
      '2 Certificate Operator seats',
      'QR verification & printable labels',
      'Append-only audit trail',
    ],
  },
  {
    id: 'Growth 100',
    name: 'Growth 100',
    targetAudience: 'Renewable 100-credit pack for growing institutes',
    quota: 100,
    isUnlimited: false,
    priceMonthly: 49,
    pricePkr: 13500,
    priceLabel: '$49 · 100 Credits',
    maxOperators: 5,
    batchCsv: true,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Priority business support',
    highlights: [
      '+100 renewable certificate credits',
      '5 Certificate Operator seats',
      'Batch CSV issuance with duplicate checks',
      'Dispute triage & email notifications',
    ],
  },
  {
    id: 'Scale 500',
    name: 'Scale 500',
    targetAudience: 'Renewable 500-credit pack for universities & boards',
    quota: 500,
    isUnlimited: false,
    priceMonthly: 149,
    pricePkr: 41500,
    priceLabel: '$149 · 500 Credits',
    maxOperators: 20,
    batchCsv: true,
    partnerApi: true,
    customBranding: false,
    supportLevel: 'Dedicated onboarding',
    highlights: [
      '+500 renewable certificate credits',
      '20 Certificate Operator seats',
      'Batch CSV + Partner REST API key',
      'Full verification analytics exports',
    ],
  },
  {
    id: 'Enterprise Unlimited',
    name: 'Enterprise Unlimited',
    targetAudience: 'Unlimited issuance for national registries & networks',
    quota: 0,
    isUnlimited: true,
    priceMonthly: 399,
    pricePkr: 110000,
    priceLabel: '$399 · Unlimited',
    maxOperators: null,
    batchCsv: true,
    partnerApi: true,
    customBranding: true,
    supportLevel: '24/7 SLA & audit compliance',
    highlights: [
      'Unlimited certificate issuance credits',
      'Unlimited Certificate Operators',
      'Batch CSV + Partner API access',
      'Dedicated compliance & SLA guarantee',
    ],
  },
];

export function getPackageTier(id: string): PackageTier {
  if (id === 'Enterprise 1000+') {
    return PACKAGE_TIERS[3];
  }
  return PACKAGE_TIERS.find((p) => p.id === id) || PACKAGE_TIERS[0];
}

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'throwawaymail.com',
  'sharklasers.com',
  'trashmail.com',
  'getnada.com',
  'dispostable.com',
]);

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function validateEmailStrict(rawEmail: unknown): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  if (typeof rawEmail !== 'string') {
    return { valid: false, normalized: '', error: 'Email address is required.' };
  }
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Email address is required.' };
  }
  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid email address (for example, name@institution.edu).',
    };
  }
  const domain = normalized.split('@')[1] || '';
  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || domain.startsWith('.') || domain.endsWith('.')) {
    return {
      valid: false,
      normalized,
      error: 'Email domain must include a valid top-level domain.',
    };
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized,
      error: 'Disposable or temporary email domains are not permitted.',
    };
  }
  return { valid: true, normalized };
}

export function sanitizePlainString(value: unknown, maxLength = 300): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
