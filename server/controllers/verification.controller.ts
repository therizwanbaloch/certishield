import type { Request, Response } from 'express';
import QRCode from 'qrcode';
import { getDatabaseStatus } from '../config/database.ts';
import { PACKAGE_TIERS, sanitizePlainString, validateEmailStrict } from '../config/packages.ts';
import {
  AuditLog,
  Certificate,
  DisputeReport,
  Organization,
  VerificationEvent,
} from '../models/index.ts';
import { computeEffectiveStatus, getAppBaseUrl } from '../services/crypto.service.ts';
import { isSmtpConfigured } from '../services/email.service.ts';

export async function getHealthStatus(_req: Request, res: Response): Promise<void> {
  const db = getDatabaseStatus();
  if (!db.connected) {
    res.status(503).json({
      status: 'degraded',
      database: db,
      smtpConfigured: isSmtpConfigured(),
      message: 'Database connection unavailable.',
    });
    return;
  }

  const [orgs, certs, verifications] = await Promise.all([
    Organization.countDocuments(),
    Certificate.countDocuments(),
    VerificationEvent.countDocuments(),
  ]);

  res.json({
    status: 'ok',
    database: db,
    smtpConfigured: isSmtpConfigured(),
    counts: { organizations: orgs, certificates: certs, verifications },
  });
}

export function getPackagesCatalog(_req: Request, res: Response): void {
  res.json({ packages: PACKAGE_TIERS });
}

export async function verifyCertificate(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  const rawToken = sanitizePlainString(req.query.token, 120);
  const rawId = sanitizePlainString(req.query.id, 80);
  const rawQuery = sanitizePlainString(req.query.query, 120);

  let tokenToLookup = rawToken;
  let idToLookup = rawId;

  if (!tokenToLookup && !idToLookup && rawQuery) {
    if (rawQuery.startsWith('tok_') || rawQuery.length > 24) {
      tokenToLookup = rawQuery;
    } else {
      idToLookup = rawQuery;
    }
  }

  if (!tokenToLookup && !idToLookup) {
    res.status(400).json({ error: 'Provide a Certificate ID or QR verification token.' });
    return;
  }

  const lookupMethod: 'qr_token' | 'manual_id' = tokenToLookup ? 'qr_token' : 'manual_id';
  const cert = tokenToLookup
    ? await Certificate.findOne({ publicToken: tokenToLookup }).lean()
    : await Certificate.findOne({ certificateId: idToLookup.toUpperCase() }).lean();

  const responseTimeMs = Math.max(1, Date.now() - startedAt);
  const serverVerifiedAt = new Date().toISOString();

  if (!cert) {
    await VerificationEvent.create({
      certificateId: idToLookup ? idToLookup.toUpperCase() : '',
      publicTokenUsed: lookupMethod === 'qr_token',
      lookupMethod,
      resultStatus: 'Invalid / Not Found',
      organizationId: null,
      responseTimeMs,
    });

    res.status(200).json({
      found: false,
      resultStatus: 'Invalid / Not Found',
      serverVerifiedAt,
      responseTimeMs,
      message:
        'No matching certificate record exists in the CertiShield registry. Verify the Certificate ID or scan the original QR code again.',
      tamperNotice:
        'If a presented PDF or printed certificate claims to match this registry, treat the document as unverified and report it below.',
    });
    return;
  }

  const effectiveStatus = computeEffectiveStatus(cert);

  await VerificationEvent.create({
    certificateId: cert.certificateId,
    publicTokenUsed: lookupMethod === 'qr_token',
    lookupMethod,
    resultStatus: effectiveStatus,
    organizationId: cert.organizationId,
    responseTimeMs,
  });

  const org = await Organization.findById(cert.organizationId)
    .select('name domain website country status')
    .lean();

  res.json({
    found: true,
    resultStatus: effectiveStatus,
    lookupMethod,
    serverVerifiedAt,
    responseTimeMs,
    tamperNotice:
      'Compare the holder name, credential title, issuing institution, issue date, and SHA-256 fingerprint displayed below directly against the physical or PDF document presented to you.',
    certificate: {
      certificateId: cert.certificateId,
      publicToken: cert.publicToken,
      organizationName: cert.organizationName,
      organizationDomain: org?.domain || '',
      organizationWebsite: org?.website || '',
      organizationCountry: org?.country || '',
      holderName: cert.holderName,
      title: cert.title,
      type: cert.type,
      description: cert.description,
      issueDate: cert.issueDate,
      completionDate: cert.completionDate,
      expiryDate: cert.expiryDate,
      revokedAt: cert.revokedAt,
      revocationReason: cert.status === 'Revoked' ? cert.revocationReason : '',
      documentHash: cert.documentHash,
      correctionCount: cert.correctionHistory?.length || 0,
    },
  });
}

export async function getCertificateQr(req: Request, res: Response): Promise<void> {
  const certificateId = sanitizePlainString(req.params.certificateId, 80).toUpperCase();
  const cert = await Certificate.findOne({ certificateId })
    .select('certificateId publicToken holderName title organizationName')
    .lean();
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found.' });
    return;
  }

  const verifyUrl = `${getAppBaseUrl(req)}/?token=${encodeURIComponent(cert.publicToken)}`;
  const [svg, pngDataUrl] = await Promise.all([
    QRCode.toString(verifyUrl, {
      type: 'svg',
      margin: 1,
      width: 220,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }),
    QRCode.toDataURL(verifyUrl, {
      margin: 2,
      width: 512,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }),
  ]);

  res.json({
    certificateId: cert.certificateId,
    verifyUrl,
    svg,
    pngDataUrl,
  });
}

export async function submitDisputeReport(req: Request, res: Response): Promise<void> {
  const certificateId = sanitizePlainString(req.body?.certificateId, 80).toUpperCase();
  const reporterName = sanitizePlainString(req.body?.reporterName, 100);
  const emailCheck = validateEmailStrict(req.body?.reporterEmail);
  const category = sanitizePlainString(req.body?.category, 80);
  const details = sanitizePlainString(req.body?.details, 1000);

  const allowedCategories = [
    'Incorrect Holder Name',
    'Wrong Date / Credential',
    'Suspected Forgery',
    'Unauthorized Issuer',
    'Other',
  ];

  if (!certificateId || certificateId.length < 4) {
    res.status(400).json({ error: 'Provide the Certificate ID under review.' });
    return;
  }
  if (!reporterName || reporterName.length < 2) {
    res.status(400).json({ error: 'Reporter name is required.' });
    return;
  }
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (!allowedCategories.includes(category)) {
    res.status(400).json({ error: 'Select a valid report category.' });
    return;
  }
  if (!details || details.length < 10) {
    res.status(400).json({
      error: 'Please describe the discrepancy in at least 10 characters.',
    });
    return;
  }

  const cert = await Certificate.findOne({ certificateId }).lean();
  const dispute = await DisputeReport.create({
    certificateId,
    organizationId: cert ? cert.organizationId : null,
    reporterName,
    reporterEmail: emailCheck.normalized,
    category,
    details,
    status: 'Open',
  });

  await AuditLog.create({
    actorEmail: emailCheck.normalized,
    actorRole: 'Public Verifier',
    organizationId: cert ? cert.organizationId : null,
    action: 'DISPUTE_SUBMITTED',
    targetType: 'DisputeReport',
    targetId: String(dispute._id),
    summary: `Submitted ${category} report for ${certificateId}.`,
  });

  res.status(201).json({
    message: 'Report submitted to the issuing organization and registry compliance team.',
    disputeId: String(dispute._id),
  });
}
