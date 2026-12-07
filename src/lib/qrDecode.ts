import jsQR from 'jsqr';

export interface DecodedImageResult {
  qrPayload: string;
  compactPngDataUrl: string;
}

function readImageElement(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function tryDecodeAtScale(img: HTMLImageElement, maxDimension: number): string | null {
  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  if (longest <= 0) return null;

  const scale = longest > maxDimension ? maxDimension / longest : 1;
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const decoded = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return decoded?.data ? decoded.data.trim() : null;
}

function buildCompactQrPng(img: HTMLImageElement, maxSide = 420): string {
  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}

export async function decodeQrFromImageFile(file: File): Promise<DecodedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a PNG, JPG, or WebP image.');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 6 MB.');
  }

  const { img, objectUrl } = await readImageElement(file);
  try {
    const payload =
      tryDecodeAtScale(img, 1400) ||
      tryDecodeAtScale(img, 800) ||
      tryDecodeAtScale(img, 480) ||
      '';
    const compactPngDataUrl = buildCompactQrPng(img, 420);
    return { qrPayload: payload, compactPngDataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function extractVerificationQuery(rawScanned: string): {
  value: string;
  mode: 'auto' | 'token' | 'id';
} {
  const trimmed = rawScanned.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const token = parsed.searchParams.get('token');
      if (token && token.trim()) {
        return { value: token.trim(), mode: 'token' };
      }
      const id = parsed.searchParams.get('id');
      if (id && id.trim()) {
        return { value: id.trim(), mode: 'id' };
      }
    } catch {
      // Fallback to raw trimmed string
    }
  }
  return { value: trimmed, mode: 'auto' };
}
