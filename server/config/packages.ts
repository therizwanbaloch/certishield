export interface PackageTier {
  id: 'Starter 50' | 'Growth 100' | 'Scale 500' | 'Enterprise 1000+';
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

export const PACKAGE_TIERS: PackageTier[] = [
  {
    id: 'Starter 50',
    name: 'Starter 50',
    targetAudience: 'For early-stage academies and pilot programs',
    quota: 50,
    priceMonthly: 0,
    priceLabel: 'Free Trial',
    maxOperators: 2,
    batchCsv: false,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Standard email support',
    highlights: [
      'Up to 50 issued certificates',
      '2 Certificate Operator seats',
      'QR verification & printable labels',
      'Append-only audit trail',
    ],
  },
  {
    id: 'Growth 100',
    name: 'Growth 100',
    targetAudience: 'For growing training institutes and bootcamps',
    quota: 100,
    priceMonthly: 49,
    priceLabel: '$49 / mo',
    maxOperators: 5,
    batchCsv: true,
    partnerApi: false,
    customBranding: false,
    supportLevel: 'Priority business support',
    highlights: [
      'Up to 100 issued certificates',
      '5 Certificate Operator seats',
      'Batch CSV issuance with duplicate checks',
      'Dispute triage & email notifications',
    ],
  },
  {
    id: 'Scale 500',
    name: 'Scale 500',
    targetAudience: 'For regional universities and certifying bodies',
    quota: 500,
    priceMonthly: 149,
    priceLabel: '$149 / mo',
    maxOperators: 20,
    batchCsv: true,
    partnerApi: true,
    customBranding: false,
    supportLevel: 'Dedicated onboarding',
    highlights: [
      'Up to 500 issued certificates',
      '20 Certificate Operator seats',
      'Batch CSV + Partner REST API key',
      'Full verification analytics exports',
    ],
  },
  {
    id: 'Enterprise 1000+',
    name: 'Enterprise 1000+',
    targetAudience: 'For national registries and enterprise networks',
    quota: 5000,
    priceMonthly: 399,
    priceLabel: '$399 / mo',
    maxOperators: null,
    batchCsv: true,
    partnerApi: true,
    customBranding: true,
    supportLevel: '24/7 SLA & audit compliance',
    highlights: [
      '1,000+ (up to 5,000) certificates',
      'Unlimited Certificate Operators',
      'Partner API + custom verification domain',
      'Dedicated compliance & SLA guarantee',
    ],
  },
];

export function getPackageTier(id: string): PackageTier {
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
