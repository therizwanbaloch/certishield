import type { Response } from 'express';
import { z } from 'zod';
import {
  escapeRegex,
  getPackageTier,
  sanitizePlainString,
  validateEmailStrict,
} from '../config/packages.ts';
import type { AuthenticatedRequest } from '../middlewares/index.ts';
import { AuditLog, Certificate, Organization } from '../models/index.ts';
import {
  computeDocumentHash,
  computeEffectiveStatus,
  generateCertificateId,
  generatePublicToken,
  getAppBaseUrl,
} from '../services/crypto.service.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';

const issueSchema = z.object({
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

export async function listOrgCertificates(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orgId = req.authUser!.organizationId;
  const q = sanitizePlainString(req.query.q, 100);
  const statusFilter = sanitizePlainString(req.query.status, 30);
  const typeFilter = sanitizePlainString(req.query.type, 60);

  const query: Record<string, unknown> = { organizationId: orgId };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    query.$or = [{ certificateId: regex }, { holderName: regex }, { title: regex }];
  }
  if (typeFilter && typeFilter !== 'All') {
    query.type = typeFilter;
  }

  const rawCerts = await Certificate.find(query).sort({ createdAt: -1 }).limit(250).lean();
  const enriched = rawCerts
    .map((c) => ({
      ...c,
      effectiveStatus: computeEffectiveStatus(c),
    }))
    .filter((c) => !statusFilter || statusFilter === 'All' || c.effectiveStatus === statusFilter);

  res.json({ certificates: enriched });
}

export async function issueCertificate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = issueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid certificate fields.' });
    return;
  }

  const org = await Organization.findById(req.authUser!.organizationId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  if (org.status !== 'Approved') {
    res.status(403).json({
      error: `Issuance blocked: your organization is currently ${org.status}. Only Approved organizations may issue certificates.`,
    });
    return;
  }
  if (!org.isUnlimited && org.certificatesUsed >= org.certificateQuota) {
    res.status(403).json({
      error: `Certificate credits exhausted (${org.certificatesUsed}/${org.certificateQuota} used on ${org.packageTier}). Renew or upgrade your credit package in Quota & Billing to continue issuing certificates.`,
    });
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
      error: `Certificate ID ${certificateId} already exists. Provide a unique ID or leave blank to auto-generate.`,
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
    organizationId: org._id,
    organizationName: org.name,
    holderName,
    holderEmail: normalizedHolderEmail,
    title,
    type: certType,
    description,
    issueDate: issueDateObj,
    completionDate: parsed.data.completionDate ? new Date(parsed.data.completionDate) : null,
    expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : null,
    status: 'Valid',
    issuedByEmail: req.authUser!.email,
    documentHash: computeDocumentHash({
      certificateId,
      organizationName: org.name,
      holderName,
      title,
      issueDate: issueDateObj.toISOString().slice(0, 10),
    }),
  });

  org.certificatesUsed += 1;
  await org.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'CERT_ISSUED',
    targetType: 'Certificate',
    targetId: cert.certificateId,
    summary: `Issued ${cert.certificateId} to ${cert.holderName} (${cert.title}).`,
  });

  if (normalizedHolderEmail) {
    const verifyUrl = `${getAppBaseUrl(req)}/?token=${encodeURIComponent(cert.publicToken)}`;
    await dispatchTransactionalEmail({
      recipientEmail: normalizedHolderEmail,
      organizationId: org._id,
      template: 'CERT_ISSUED',
      subject: `Certificate Issued: ${cert.title} (${cert.certificateId})`,
      textBody: `${org.name} has issued your certificate "${cert.title}" (${cert.certificateId}). Verify at ${verifyUrl}`,
      bodySummary: `Issued certificate notice sent to ${normalizedHolderEmail} for ${cert.certificateId}.`,
    });
  }

  res.status(201).json({
    certificate: { ...cert.toObject(), effectiveStatus: computeEffectiveStatus(cert) },
  });
}

export async function issueCertificateBatch(req: AuthenticatedRequest, res: Response): Promise<void> {
  const org = await Organization.findById(req.authUser!.organizationId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  if (org.status !== 'Approved') {
    res.status(403).json({ error: 'Only Approved organizations may run batch issuance.' });
    return;
  }

  const tier = getPackageTier(org.packageTier);
  if (!tier.batchCsv) {
    res.status(403).json({
      error: 'Batch CSV issuance requires Growth 100, Scale 500, or Enterprise Unlimited tier.',
    });
    return;
  }

  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0 || rows.length > 250) {
    res.status(400).json({ error: 'Provide between 1 and 250 certificate rows per batch.' });
    return;
  }

  if (!org.isUnlimited) {
    const remaining = org.certificateQuota - org.certificatesUsed;
    if (rows.length > remaining) {
      res.status(403).json({
        error: `Batch size (${rows.length}) exceeds your remaining certificate credits (${remaining}). Purchase or renew credits to continue.`,
      });
      return;
    }
  }

  const created: string[] = [];
  const createdCertificates: Array<{
    certificateId: string;
    publicToken: string;
    holderName: string;
    title: string;
    issueDate: string;
    verifyUrl: string;
  }> = [];
  const skipped: Array<{ row: number; reason: string }> = [];
  const appBase = getAppBaseUrl(req);

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i] || {};
    const parsed = issueSchema.safeParse(raw);
    if (!parsed.success) {
      skipped.push({
        row: i + 1,
        reason: parsed.error.issues[0]?.message || 'Missing required fields',
      });
      continue;
    }

    let normalizedHolderEmail = '';
    if (parsed.data.holderEmail && parsed.data.holderEmail.trim()) {
      const check = validateEmailStrict(parsed.data.holderEmail);
      if (!check.valid) {
        skipped.push({ row: i + 1, reason: `Invalid email: ${check.error}` });
        continue;
      }
      normalizedHolderEmail = check.normalized;
    }

    const certificateId = parsed.data.certificateId?.trim()
      ? parsed.data.certificateId.trim().toUpperCase()
      : generateCertificateId(org.slug);

    const exists = await Certificate.findOne({ certificateId }).lean();
    if (exists) {
      skipped.push({ row: i + 1, reason: `Duplicate Certificate ID ${certificateId}` });
      continue;
    }

    const issueDateObj = new Date(parsed.data.issueDate);
    if (Number.isNaN(issueDateObj.getTime())) {
      skipped.push({ row: i + 1, reason: 'Invalid issueDate format' });
      continue;
    }

    const holderName = sanitizePlainString(parsed.data.holderName, 140);
    const title = sanitizePlainString(parsed.data.title, 200);
    const publicToken = generatePublicToken();

    await Certificate.create({
      certificateId,
      publicToken,
      organizationId: org._id,
      organizationName: org.name,
      holderName,
      holderEmail: normalizedHolderEmail,
      title,
      type: parsed.data.type || 'Professional Certification',
      description: sanitizePlainString(parsed.data.description || '', 800),
      issueDate: issueDateObj,
      completionDate: parsed.data.completionDate ? new Date(parsed.data.completionDate) : null,
      expiryDate: parsed.data.expiryDate ? new Date(parsed.data.expiryDate) : null,
      status: 'Valid',
      issuedByEmail: req.authUser!.email,
      documentHash: computeDocumentHash({
        certificateId,
        organizationName: org.name,
        holderName,
        title,
        issueDate: issueDateObj.toISOString().slice(0, 10),
      }),
    });

    created.push(certificateId);
    createdCertificates.push({
      certificateId,
      publicToken,
      holderName,
      title,
      issueDate: issueDateObj.toISOString().slice(0, 10),
      verifyUrl: `${appBase}/?token=${encodeURIComponent(publicToken)}`,
    });
  }

  if (created.length > 0) {
    org.certificatesUsed += created.length;
    await org.save();

    await AuditLog.create({
      actorUserId: req.authUser!.userId,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      organizationId: org._id,
      action: 'CERT_BATCH_ISSUED',
      targetType: 'CertificateBatch',
      targetId: `${created.length} records`,
      summary: `Batch issued ${created.length} certificate(s) (${skipped.length} skipped).`,
    });
  }

  res.status(201).json({
    createdCount: created.length,
    skippedCount: skipped.length,
    createdIds: created,
    createdCertificates,
    skipped,
  });
}

export async function correctCertificate(req: AuthenticatedRequest, res: Response): Promise<void> {
  // Strictly reject attempts to mutate immutable identifiers (AT-12)
  if (
    'certificateId' in (req.body || {}) ||
    'publicToken' in (req.body || {}) ||
    'organizationId' in (req.body || {}) ||
    'status' in (req.body || {})
  ) {
    res.status(400).json({
      error:
        'Certificate ID, public verification token, organization ID, and revocation status cannot be modified via record correction.',
    });
    return;
  }

  const reason = sanitizePlainString(req.body?.correctionReason, 300);
  if (!reason || reason.length < 5) {
    res.status(400).json({
      error: 'A correction reason (min 5 characters) is mandatory for audit compliance.',
    });
    return;
  }

  const cert = await Certificate.findOne({
    _id: req.params.id,
    organizationId: req.authUser!.organizationId,
  });
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found in your organization.' });
    return;
  }
  if (cert.status === 'Revoked') {
    res.status(400).json({ error: 'Revoked certificates cannot be edited.' });
    return;
  }

  const before = {
    holderName: cert.holderName,
    title: cert.title,
    type: cert.type,
    description: cert.description,
    completionDate: cert.completionDate,
    expiryDate: cert.expiryDate,
  };

  if (typeof req.body?.holderName === 'string' && req.body.holderName.trim().length >= 2) {
    cert.holderName = sanitizePlainString(req.body.holderName, 140);
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
    cert.title = sanitizePlainString(req.body.title, 200);
  }
  if (typeof req.body?.description === 'string') {
    cert.description = sanitizePlainString(req.body.description, 800);
  }
  if (req.body?.type) {
    cert.type = req.body.type;
  }
  if (req.body?.completionDate !== undefined) {
    cert.completionDate = req.body.completionDate ? new Date(req.body.completionDate) : null;
  }
  if (req.body?.expiryDate !== undefined) {
    cert.expiryDate = req.body.expiryDate ? new Date(req.body.expiryDate) : null;
  }

  cert.documentHash = computeDocumentHash({
    certificateId: cert.certificateId,
    organizationName: cert.organizationName,
    holderName: cert.holderName,
    title: cert.title,
    issueDate: cert.issueDate.toISOString().slice(0, 10),
  });

  const after = {
    holderName: cert.holderName,
    title: cert.title,
    type: cert.type,
    description: cert.description,
    completionDate: cert.completionDate,
    expiryDate: cert.expiryDate,
  };

  cert.correctionHistory.push({
    editedAt: new Date(),
    editedByEmail: req.authUser!.email,
    reason,
    before,
    after,
  });

  await cert.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: cert.organizationId,
    action: 'CERT_CORRECTED',
    targetType: 'Certificate',
    targetId: cert.certificateId,
    summary: `Corrected ${cert.certificateId}: ${reason}`,
    before,
    after,
  });

  res.json({
    certificate: { ...cert.toObject(), effectiveStatus: computeEffectiveStatus(cert) },
  });
}

export async function revokeCertificate(req: AuthenticatedRequest, res: Response): Promise<void> {
  const reason = sanitizePlainString(req.body?.reason, 400);
  if (!reason || reason.length < 5) {
    res.status(400).json({ error: 'Provide a clear revocation reason (min 5 characters).' });
    return;
  }

  const cert = await Certificate.findOne({
    _id: req.params.id,
    organizationId: req.authUser!.organizationId,
  });
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found in your organization.' });
    return;
  }
  if (cert.status === 'Revoked') {
    res.status(400).json({ error: 'Certificate is already revoked.' });
    return;
  }

  cert.status = 'Revoked';
  cert.revokedAt = new Date();
  cert.revocationReason = reason;
  cert.revokedByEmail = req.authUser!.email;
  await cert.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: cert.organizationId,
    action: 'CERT_REVOKED',
    targetType: 'Certificate',
    targetId: cert.certificateId,
    summary: `Revoked ${cert.certificateId}: ${reason}`,
    before: { status: 'Valid' },
    after: { status: 'Revoked', revocationReason: reason },
  });

  if (cert.holderEmail) {
    await dispatchTransactionalEmail({
      recipientEmail: cert.holderEmail,
      organizationId: cert.organizationId,
      template: 'CERT_REVOKED',
      subject: `Certificate Revoked: ${cert.certificateId}`,
      textBody: `Your certificate ${cert.certificateId} (${cert.title}) has been revoked by ${cert.organizationName}. Reason: ${reason}`,
      bodySummary: `Revocation notification sent to ${cert.holderEmail}.`,
    });
  }

  res.json({
    certificate: { ...cert.toObject(), effectiveStatus: 'Revoked' },
  });
}
