import crypto from 'crypto';

const CLOUDINARY_URL_PREFIX = 'https://res.cloudinary.com/';
const RASTER_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

function getCloudinaryCredentials(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
} {
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
  };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  return Boolean(cloudName && apiKey && apiSecret);
}

export function isValidCloudinaryImageUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 600) return false;
  if (!trimmed.startsWith(CLOUDINARY_URL_PREFIX)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export function validateRasterImageInput(
  raw: unknown,
  maxBase64Length = 1_600_000
): { valid: boolean; value: string; isCloudinaryUrl: boolean } {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: '', isCloudinaryUrl: false };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: '', isCloudinaryUrl: false };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '', isCloudinaryUrl: false };
  }
  if (isValidCloudinaryImageUrl(trimmed)) {
    return { valid: true, value: trimmed, isCloudinaryUrl: true };
  }
  if (trimmed.length > maxBase64Length) {
    return { valid: false, value: '', isCloudinaryUrl: false };
  }
  if (!RASTER_DATA_URL_REGEX.test(trimmed)) {
    return { valid: false, value: '', isCloudinaryUrl: false };
  }
  return { valid: true, value: trimmed, isCloudinaryUrl: false };
}

/**
 * Uploads a validated PNG/JPEG/WebP data URL to Cloudinary using server-side SHA-1 signing.
 * Returns the existing URL if already hosted on Cloudinary, or keeps the validated data URL
 * when Cloudinary credentials are not yet configured in the runtime environment.
 */
export async function storeImageInCloudinary(params: {
  rawImage: unknown;
  folder: 'certishield/receipts' | 'certishield/wallet-qrs';
  maxBase64Length?: number;
}): Promise<{ valid: boolean; url: string; storedInCloudinary: boolean; error?: string }> {
  const checked = validateRasterImageInput(params.rawImage, params.maxBase64Length);
  if (!checked.valid) {
    return {
      valid: false,
      url: '',
      storedInCloudinary: false,
      error: 'Image must be a valid PNG, JPEG, or WebP file.',
    };
  }
  if (!checked.value) {
    return { valid: true, url: '', storedInCloudinary: false };
  }
  if (checked.isCloudinaryUrl) {
    return { valid: true, url: checked.value, storedInCloudinary: true };
  }

  if (!isCloudinaryConfigured()) {
    return { valid: true, url: checked.value, storedInCloudinary: false };
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signaturePayload = `folder=${params.folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

  const formData = new FormData();
  formData.append('file', checked.value);
  formData.append('api_key', apiKey);
  formData.append('timestamp', timestamp);
  formData.append('folder', params.folder);
  formData.append('signature', signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const payload = (await response.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };

  if (!response.ok || !payload.secure_url || !isValidCloudinaryImageUrl(payload.secure_url)) {
    return {
      valid: false,
      url: '',
      storedInCloudinary: false,
      error: payload?.error?.message || 'Cloudinary image upload failed.',
    };
  }

  return {
    valid: true,
    url: payload.secure_url,
    storedInCloudinary: true,
  };
}
