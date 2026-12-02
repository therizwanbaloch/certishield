import crypto from 'crypto';
import type { Request } from 'express';

export function computeDocumentHash(payload: {
  certificateId: string;
  organizationName: string;
  holderName: string;
  title: string;
  issueDate: string;
}): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function hashOtpCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export function generateNumericOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function generatePublicToken(): string {
  return `tok_${crypto.randomBytes(16).toString('hex')}`;
}

export function generateCertificateId(orgSlug: string): string {
  const year = new Date().getFullYear();
  const prefix = orgSlug
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CS-${year}-${prefix}${suffix}`;
}

export function computeEffectiveStatus(cert: {
  status: string;
  expiryDate?: Date | string | null;
}): 'Valid' | 'Revoked' | 'Expired' {
  if (cert.status === 'Revoked') return 'Revoked';
  if (cert.expiryDate && new Date(cert.expiryDate).getTime() < Date.now()) {
    return 'Expired';
  }
  return 'Valid';
}

export function getAppBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}
