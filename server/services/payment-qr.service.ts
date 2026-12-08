import QRCode from 'qrcode';

export type LocalProvider =
  | 'Easypaisa'
  | 'JazzCash'
  | 'Bank Transfer'
  | 'SadaPay'
  | 'NayaPay';

function formatTlv(tag: string, value: string): string {
  const safeVal = value.slice(0, 99);
  const len = String(safeVal.length).padStart(2, '0');
  return `${tag}${len}${safeVal}`;
}

export function calculateEmvCrc16(payloadWithoutChecksum: string): string {
  const data = `${payloadWithoutChecksum}6304`;
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function resolveFinancialInstitutionName(provider: string, bankName?: string): string {
  if (bankName && bankName.trim()) {
    return bankName.trim().slice(0, 25);
  }
  const normalized = provider.trim().toLowerCase();
  if (normalized.includes('jazzcash')) return 'Mobilink Microfinance';
  if (normalized.includes('easypaisa')) return 'Telenor Microfinance';
  if (normalized.includes('sadapay')) return 'SadaPay';
  if (normalized.includes('nayapay')) return 'NayaPay';
  if (normalized.includes('upaisa')) return 'U Microfinance Bank';
  return provider.trim().slice(0, 25) || 'Raast Pakistan';
}

function normalizeBeneficiaryAccount(rawAccount: string): string {
  const compact = rawAccount.replace(/[\s-]+/g, '').trim();
  if (/^pk[0-9]{2}[a-z0-9]{20}$/i.test(compact)) {
    return compact.toUpperCase();
  }
  // Normalize Pakistani 03XXXXXXXXX mobile number to international +92 / 92 Raast alias format if numeric mobile
  if (/^03\d{9}$/.test(compact)) {
    return `92${compact.slice(1)}`;
  }
  return compact;
}

/**
 * Validates raster image URLs (Cloudinary HTTPS or PNG/JPEG/WebP data URLs; blocks SVG/script URLs)
 * when an Admin uploads their native JazzCash / Easypaisa / Bank app QR screenshot directly.
 */
export function sanitizeRasterQrDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://res.cloudinary.com/') && trimmed.length <= 600) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com') {
        return trimmed;
      }
    } catch {
      return '';
    }
  }
  if (trimmed.length > 450_000) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

/**
 * Generates an SBP Domestic Interoperable P2P Raast QR payload (Payload Format '02',
 * Scheme Identifier '30' Raast, Financial Institution Tag '03', Beneficiary IBAN/Raast ID Tag '04',
 * and CRC16-CCITT Tag '63'), OR preserves an Admin-provided native wallet QR payload string.
 */
export function buildLocalPaymentQrPayload(params: {
  provider: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  customQrPayload?: string;
}): string {
  if (params.customQrPayload && params.customQrPayload.trim().length >= 8) {
    return params.customQrPayload.trim().slice(0, 1024);
  }

  const beneficiary = normalizeBeneficiaryAccount(params.accountNumber);
  const fiName = resolveFinancialInstitutionName(params.provider, params.bankName);
  const cleanTitle = params.accountTitle.trim().slice(0, 25) || 'CertiShield';

  // SBP Interoperable P2P Raast QR template:
  // Tag 00 = '02' (SBP Domestic P2P Standard)
  // Tag 01 = '11' (Static reusable QR)
  // Tag 02 = '30' (Raast scheme)
  // Tag 03 = Financial Institution Name
  // Tag 04 = Beneficiary IBAN or Raast ID
  // Tag 06 = Particulars / Account Title
  // Tag 63 = CCITT CRC16
  const basePayload =
    formatTlv('00', '02') +
    formatTlv('01', '11') +
    formatTlv('02', '30') +
    formatTlv('03', fiName) +
    formatTlv('04', beneficiary) +
    formatTlv('06', cleanTitle);

  const crc = calculateEmvCrc16(basePayload);
  return `${basePayload}6304${crc}`;
}

export async function renderPaymentQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    margin: 2,
    width: 360,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}
