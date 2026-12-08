import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  escapeRegex,
  getPackageTier,
  sanitizePlainString,
  validateEmailStrict,
} from '../config/packages.ts';
import { AuditLog, Certificate, Organization } from '../models/index.ts';
import {
  computeDocumentHash,
  computeEffectiveStatus,
  generateCertificateId,
  generatePublicToken,
  getAppBaseUrl,
} from '../services/crypto.service.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';

export interface PartnerRequest extends Request {
  partnerOrg?: {
    _id: unknown;
    name: string;
    slug: string;
    packageTier: string;
    certificateQuota: number;
    certificatesUsed: number;
    isUnlimited?: boolean;
    status: string;
    contactEmail: string;
    partnerApiKeyPrefix?: string;
  };
}

const partnerIssueSchema = z.object({
  certificateId: z.string().max(60).optional(),
  holderName: z.string().trim().min(2, 'Holder name is required (min 2 characters).').max(140),
  holderEmail: z.string().max(254).optional(),
  title: z.string().trim().min(3, 'Credential title is required (min 3 characters).').max(200),
  type: z
    .enum([
      'Course Completion',
      'Professional Certification',
      'Academic Degree',
      'Compliance Audit',
      'Workshop',
    ])
    .optional(),
  description: z.string().max(800).optional(),
  issueDate: z.string().min(4, 'Issue date is required.'),
  completionDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
});

export async function requirePartnerApiKey(
  req: PartnerRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const headerKey = req.headers['x-api-key'];
  const bearerHeader = req.headers.authorization;
  let rawKey = '';

  if (typeof headerKey === 'string') {
    rawKey = headerKey.trim();
  } else if (typeof bearerHeader === 'string' && bearerHeader.startsWith('Bearer ')) {
    rawKey = bearerHeader.slice(7).trim();
  }

  if (!rawKey || !rawKey.startsWith('cs_live_') || rawKey.length < 24 || rawKey.length > 120) {
    res.status(401).json({ error: 'Valid Partner API key (X-API-Key: cs_live_...) is required.' });
    return;
  }

  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const org = await Organization.findOne({ partnerApiKeyHash: keyHash }).lean();

  if (!org) {
    res.status(401).json({ error: 'Invalid or revoked Partner API key.' });
    return;
  }
  if (org.status !== 'Approved') {
    res.status(403).json({
      error: `Partner API blocked: organization status is ${org.status}.`,
    });
    return;
  }
  const tier = getPackageTier(org.packageTier);
  if (!tier.partnerApi) {
    res.status(403).json({
      error: 'Partner REST API access requires Scale 500 or Enterprise Unlimited tier.',
    });
    return;
  }

  req.partnerOrg = org;
  next();
}

export async function partnerIssueCertificate(req: PartnerRequest, res: Response): Promise<void> {
  const org = req.partnerOrg!;
  const parsed = partnerIssueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid certificate fields.' });
    return;
  }

  let normalizedHolderEmail = '';
  if (parsed.data.holderEmail && parsed.data.holderEmail.trim()) {
    const emailCheck = validateEmailStrict(parsed.data.holderEmail);
    if (!emailCheck.valid) {
      res.status(400).json({ error: `Holder email invalid: ${emailCheck.error}` });
      return;
    }
    normalizedHolderEmail = emailCheck.normalized;
  }

  const issueDateObj = new Date(parsed.data.issueDate);
  if (Number.isNaN(issueDateObj.getTime())) {
    res.status(400).json({ error: 'Invalid issue date.' });
    return;
  }

  const certificateId = parsed.data.certificateId?.trim()
    ? parsed.data.certificateId.trim().toUpperCase()
    : generateCertificateId(org.slug);

  const existingCert = await Certificate.findOne({ certificateId }).lean();
  if (existingCert) {
    res.status(409).json({
      error: `Certificate ID ${certificateId} already exists.`,
    });
    return;
  }

  // Atomic credit reservation prevents parallel API calls from exceeding quota
  const reservedOrg = org.isUnlimited
    ? await Organization.findOneAndUpdate(
        { _id: org._id, status: 'Approved' },
        { $inc: { certificatesUsed: 1 } },
        { new: true }
      )
    : await Organization.findOneAndUpdate(
        {
          _id: org._id,
          status: 'Approved',
          $expr: { $lt: ['$certificatesUsed', '$certificateQuota'] },
        },
        { $inc: { certificatesUsed: 1 } },
        { new: true }
      );

  if (!reservedOrg) {
    res.status(403).json({
      error: 'Certificate credits exhausted or organization is not approved.',
    });
    return;
  }

  const publicToken = generatePublicToken();
  const holderName = sanitizePlainString(parsed.data.holderName, 140);
  const title = sanitizePlainString(parsed.data.title, 200);
  const certType = parsed.data.type || 'Professional Certification';
  const description = sanitizePlainString(parsed.data.description || '', 800);

  const cert = await Certificate.create({
    certificateId,
    publicToken,
    organizationId: reservedOrg._id,
    organizationName: reservedOrg.name,
    holderName,
    holderEmail: normalizedHolderEmail,
    title,
    type: certType,
    description,
    issueDate: issueDateObj,
    completionDate: parsed.data.completionDate ? new Date(parsed.data.completionDate) : null,
    expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : null,
    status: 'Valid',
    issuedByEmail: `partner-api:${reservedOrg.partnerApiKeyPrefix || 'key'}`,
    documentHash: computeDocumentHash({
      certificateId,
      organizationName: reservedOrg.name,
      holderName,
      title,
      issueDate: issueDateObj.toISOString().slice(0, 10),
    }),
  });

  await AuditLog.create({
    actorEmail: `partner-api:${reservedOrg.partnerApiKeyPrefix || 'key'}`,
    actorRole: 'Partner API',
    organizationId: reservedOrg._id,
    action: 'PARTNER_CERT_ISSUED',
    targetType: 'Certificate',
    targetId: cert.certificateId,
    summary: `Issued certificate ${cert.certificateId} for ${holderName} via Partner REST API.`,
  });

  const baseUrl = getAppBaseUrl(req);
  const verificationUrl = `${baseUrl}/?token=${cert.publicToken}`;
  const qrImageUrl = `${baseUrl}/api/certificates/${encodeURIComponent(cert.certificateId)}/qr`;

  if (normalizedHolderEmail) {
    await dispatchTransactionalEmail({
      recipientEmail: normalizedHolderEmail,
      organizationId: reservedOrg._id,
      template: 'CERTIFICATE_ISSUED',
      subject: `Credential Issued: ${cert.title} (${cert.certificateId})`,
      textBody: `${reservedOrg.name} issued "${cert.title}" (${cert.certificateId}). Verify anytime at ${verificationUrl}`,
      bodySummary: `Notified ${normalizedHolderEmail} for ${cert.certificateId} via Partner API.`,
    });
  }

  res.status(201).json({
    certificate: {
      certificateId: cert.certificateId,
      publicToken: cert.publicToken,
      holderName: cert.holderName,
      holderEmail: cert.holderEmail,
      title: cert.title,
      type: cert.type,
      issueDate: cert.issueDate,
      expiryDate: cert.expiryDate,
      status: cert.status,
      documentHash: cert.documentHash,
    },
    verificationUrl,
    qrImageUrl,
    remainingCredits: reservedOrg.isUnlimited
      ? null
      : Math.max(0, reservedOrg.certificateQuota - reservedOrg.certificatesUsed),
  });
}

export async function partnerListCertificates(req: PartnerRequest, res: Response): Promise<void> {
  const org = req.partnerOrg!;
  const q = sanitizePlainString(req.query.q, 100);
  const query: Record<string, unknown> = { organizationId: org._id };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    query.$or = [{ certificateId: regex }, { holderName: regex }, { title: regex }];
  }

  const baseUrl = getAppBaseUrl(req);
  const certs = await Certificate.find(query).sort({ createdAt: -1 }).limit(100).lean();
  res.json({
    certificates: certs.map((c) => ({
      certificateId: c.certificateId,
      publicToken: c.publicToken,
      holderName: c.holderName,
      holderEmail: c.holderEmail,
      title: c.title,
      type: c.type,
      issueDate: c.issueDate,
      expiryDate: c.expiryDate,
      status: computeEffectiveStatus(c),
      documentHash: c.documentHash,
      verificationUrl: `${baseUrl}/?token=${c.publicToken}`,
      qrImageUrl: `${baseUrl}/api/certificates/${encodeURIComponent(c.certificateId)}/qr`,
    })),
  });
}

export async function partnerGetCertificate(req: PartnerRequest, res: Response): Promise<void> {
  const org = req.partnerOrg!;
  const certId = sanitizePlainString(req.params.certificateId, 80).toUpperCase();
  const cert = await Certificate.findOne({ certificateId: certId, organizationId: org._id }).lean();
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found for this organization.' });
    return;
  }

  const baseUrl = getAppBaseUrl(req);
  res.json({
    certificate: {
      certificateId: cert.certificateId,
      publicToken: cert.publicToken,
      holderName: cert.holderName,
      holderEmail: cert.holderEmail,
      title: cert.title,
      type: cert.type,
      issueDate: cert.issueDate,
      expiryDate: cert.expiryDate,
      status: computeEffectiveStatus(cert),
      documentHash: cert.documentHash,
      verificationUrl: `${baseUrl}/?token=${cert.publicToken}`,
      qrImageUrl: `${baseUrl}/api/certificates/${encodeURIComponent(cert.certificateId)}/qr`,
    },
  });
}

export async function partnerRevokeCertificate(req: PartnerRequest, res: Response): Promise<void> {
  const org = req.partnerOrg!;
  const certId = sanitizePlainString(req.params.certificateId, 80).toUpperCase();
  const reason = sanitizePlainString(req.body?.reason, 300);
  if (reason.length < 4) {
    res.status(400).json({ error: 'Provide a revocation reason (minimum 4 characters).' });
    return;
  }

  const cert = await Certificate.findOne({ certificateId: certId, organizationId: org._id });
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found for this organization.' });
    return;
  }
  if (cert.status === 'Revoked') {
    res.status(409).json({ error: 'Certificate is already revoked.' });
    return;
  }

  cert.status = 'Revoked';
  cert.revokedAt = new Date();
  cert.revocationReason = reason;
  await cert.save();

  await AuditLog.create({
    actorEmail: `partner-api:${org.partnerApiKeyPrefix || 'key'}`,
    actorRole: 'Partner API',
    organizationId: org._id,
    action: 'PARTNER_CERT_REVOKED',
    targetType: 'Certificate',
    targetId: cert.certificateId,
    summary: `Revoked certificate ${cert.certificateId} via Partner REST API: ${reason}`,
  });

  res.json({
    certificateId: cert.certificateId,
    status: cert.status,
    revokedAt: cert.revokedAt,
    revocationReason: cert.revocationReason,
  });
}
