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
    targetAudience: 'For new institutions and pilot programs.',
    quota: 20,
    isUnlimited: false,
    priceMonthly: 0,
    pricePkr: 0,
    priceLabel: 'Free',
    maxOperators: 2,
    batchCsv: false,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Email',
    highlights: [
      '20 certificate credits',
      '2 Certificate Operator seats',
      'QR verification',
      'Printable QR labels',
      'Audit history',
      'Individual certificate issuance',
    ],
  },
  {
    id: 'Growth 100',
    name: 'Growth 100',
    targetAudience: 'For institutions with regular certificate issuance needs.',
    quota: 100,
    isUnlimited: false,
    priceMonthly: 49,
    pricePkr: 13500,
    priceLabel: '$49 USD',
    maxOperators: 5,
    batchCsv: true,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Priority',
    highlights: [
      '100 certificate credits',
      '5 Certificate Operator seats',
      'Batch CSV issuance (up to 250 rows per batch)',
      'Duplicate checks',
      'Dispute management',
      'Email notifications',
    ],
  },
  {
    id: 'Scale 500',
    name: 'Scale 500',
    targetAudience: 'For universities and larger educational organizations.',
    quota: 500,
    isUnlimited: false,
    priceMonthly: 149,
    pricePkr: 41500,
    priceLabel: '$149 USD',
    maxOperators: 20,
    batchCsv: true,
    partnerApi: true,
    customBranding: false,
    supportLevel: 'Dedicated Onboarding',
    highlights: [
      '500 certificate credits',
      '20 Certificate Operator seats',
      'Batch CSV issuance (up to 250 rows per batch)',
      'Partner REST API access',
      'Verification analytics exports',
      'Dedicated onboarding',
    ],
  },
  {
    id: 'Enterprise Unlimited',
    name: 'Enterprise Unlimited',
    targetAudience: 'For large institutions and credential networks.',
    quota: 0,
    isUnlimited: true,
    priceMonthly: 399,
    pricePkr: 110000,
    priceLabel: '$399 USD',
    maxOperators: null,
    batchCsv: true,
    partnerApi: true,
    customBranding: true,
    supportLevel: '24/7 SLA',
    highlights: [
      'Unlimited certificate issuance',
      'Unlimited Certificate Operator seats',
      'Batch CSV issuance (up to 250 rows per batch)',
      'Partner API access',
      'Dedicated support',
      '24/7 support SLA',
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
