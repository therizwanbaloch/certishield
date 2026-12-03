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

function getProviderSchemeOid(provider: string): string {
  const normalized = provider.trim().toLowerCase();
  if (normalized.includes('easypaisa')) return 'pk.easypaisa.wallet';
  if (normalized.includes('jazzcash')) return 'pk.jazzcash.wallet';
  if (normalized.includes('sadapay')) return 'pk.sadapay.wallet';
  if (normalized.includes('nayapay')) return 'pk.nayapay.wallet';
  if (normalized.includes('upaisa')) return 'pk.upaisa.wallet';
  return 'pk.raast.iban';
}

/**
 * Generates an EMVCo / SBP Raast-compliant TLV QR payload with CRC16-CCITT checksum
 * from the Admin's local payment number / IBAN and account title.
 */
export function buildLocalPaymentQrPayload(params: {
  provider: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
}): string {
  const cleanAccount = params.accountNumber.replace(/\s+/g, '').trim();
  const cleanTitle = params.accountTitle.trim().slice(0, 25) || 'CertiShield';
  const scheme = getProviderSchemeOid(params.provider);

  const merchantAccountSub =
    formatTlv('00', scheme) +
    formatTlv('01', cleanAccount) +
    (params.bankName ? formatTlv('02', params.bankName.trim().slice(0, 30)) : '');

  const additionalData = formatTlv('05', params.provider.toUpperCase().slice(0, 20));

  const basePayload =
    formatTlv('00', '01') +
    formatTlv('01', '11') +
    formatTlv('26', merchantAccountSub) +
    formatTlv('52', '0000') +
    formatTlv('53', '586') +
    formatTlv('58', 'PK') +
    formatTlv('59', cleanTitle) +
    formatTlv('60', 'Pakistan') +
    formatTlv('62', additionalData);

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
