import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import {
  getPackageTier,
  PACKAGE_TIERS,
  sanitizePlainString,
  validateEmailStrict,
} from '../config/packages.ts';
import type { AuthenticatedRequest } from '../middlewares/index.ts';
import {
  AuditLog,
  Certificate,
  DisputeReport,
  NotificationLog,
  Organization,
  User,
  VerificationEvent,
} from '../models/index.ts';
import { computeEffectiveStatus } from '../services/crypto.service.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';

export async function getOrgOverview(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orgId = req.authUser!.organizationId;
  if (!orgId) {
    res.status(403).json({ error: 'No organization assigned to this account.' });
    return;
  }

  const org = await Organization.findById(orgId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const [certs, verificationCount, openDisputes, operatorCount, recentAudit] = await Promise.all([
    Certificate.find({ organizationId: orgId }).select('status expiryDate').lean(),
    VerificationEvent.countDocuments({ organizationId: orgId }),
    DisputeReport.countDocuments({ organizationId: orgId, status: { $in: ['Open', 'Under Review'] } }),
    User.countDocuments({ organizationId: orgId, role: 'Certificate Operator', isActive: true }),
    AuditLog.find({ organizationId: orgId }).sort({ createdAt: -1 }).limit(12).lean(),
  ]);

  let validCount = 0;
  let revokedCount = 0;
  let expiredCount = 0;
  for (const c of certs) {
    const eff = computeEffectiveStatus(c);
    if (eff === 'Valid') validCount++;
    else if (eff === 'Revoked') revokedCount++;
    else expiredCount++;
  }

  res.json({
    organization: org,
    tier: getPackageTier(org.packageTier),
    stats: {
      totalCertificates: certs.length,
      validCount,
      revokedCount,
      expiredCount,
      verificationCount,
      openDisputes,
      activeOperators: operatorCount,
      remainingQuota: org.isUnlimited ? null : Math.max(0, org.certificateQuota - org.certificatesUsed),
      isUnlimited: Boolean(org.isUnlimited),
    },
    recentAudit,
  });
}

export async function updateOrgProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orgId = req.authUser!.organizationId;
  const org = await Organization.findById(orgId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  if (org.status !== 'Approved') {
    res.status(403).json({
      error: 'Only Approved organizations can update public registry profile details.',
    });
    return;
  }

  const contactEmailCheck: { valid: boolean; normalized: string; error?: string } =
    req.body?.contactEmail
      ? validateEmailStrict(req.body.contactEmail)
      : { valid: true, normalized: org.contactEmail };
  if (!contactEmailCheck.valid) {
    res.status(400).json({ error: contactEmailCheck.error || 'Invalid contact email.' });
    return;
  }

  const before = {
    website: org.website,
    country: org.country,
    contactEmail: org.contactEmail,
    description: org.description,
  };

  org.website = sanitizePlainString(req.body?.website ?? org.website, 200);
  org.country = sanitizePlainString(req.body?.country ?? org.country, 80);
  org.contactEmail = contactEmailCheck.normalized;
  org.description = sanitizePlainString(req.body?.description ?? org.description, 500);
  await org.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'ORG_UPDATED',
    targetType: 'Organization',
    targetId: String(org._id),
    summary: `Updated profile details for ${org.name}.`,
    before,
    after: {
      website: org.website,
      country: org.country,
      contactEmail: org.contactEmail,
      description: org.description,
    },
  });

  res.json({ organization: org });
}

export async function changeOrgSubscription(req: AuthenticatedRequest, res: Response): Promise<void> {
  const org = await Organization.findById(req.authUser!.organizationId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const requestedTier = PACKAGE_TIERS.find((p) => p.id === req.body?.packageTier);
  if (!requestedTier) {
    res.status(400).json({ error: 'Select a valid CertiShield package tier.' });
    return;
  }

  if (requestedTier.priceMonthly > 0) {
    res.status(402).json({
      error: `${requestedTier.name} requires completed payment verification via Razorpay or Local Transfer (Easypaisa / JazzCash / Bank) before credits are activated.`,
      code: 'PAYMENT_REQUIRED',
    });
    return;
  }

  res.status(400).json({
    error: 'Starter 20 is a one-time free trial allocation. Select a renewable credit package to add more certificate credits.',
  });
}

export async function rotatePartnerApiKey(req: AuthenticatedRequest, res: Response): Promise<void> {
  const org = await Organization.findById(req.authUser!.organizationId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const tier = getPackageTier(org.packageTier);
  if (!tier.partnerApi) {
    res.status(403).json({
      error: 'Partner REST API keys require Scale 500 or Enterprise Unlimited package.',
    });
    return;
  }

  const rawKey = `cs_live_${crypto.randomBytes(24).toString('hex')}`;
  org.partnerApiKeyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  org.partnerApiKeyPrefix = rawKey.slice(0, 14);
  await org.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'PARTNER_API_KEY_ROTATED',
    targetType: 'Organization',
    targetId: String(org._id),
    summary: `Generated new Partner API key (${org.partnerApiKeyPrefix}...).`,
  });

  res.json({ apiKey: rawKey, prefix: org.partnerApiKeyPrefix });
}

export async function listOrgOperators(req: AuthenticatedRequest, res: Response): Promise<void> {
  const users = await User.find({ organizationId: req.authUser!.organizationId })
    .select('-passwordHash')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ operators: users });
}

export async function createOrgOperator(req: AuthenticatedRequest, res: Response): Promise<void> {
  const org = await Organization.findById(req.authUser!.organizationId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const tier = getPackageTier(org.packageTier);
  if (tier.maxOperators !== null) {
    const activeOps = await User.countDocuments({
      organizationId: org._id,
      role: 'Certificate Operator',
      isActive: true,
    });
    if (activeOps >= tier.maxOperators) {
      res.status(403).json({
        error: `Your ${tier.id} plan allows up to ${tier.maxOperators} active Certificate Operators. Upgrade your package to add more seats.`,
      });
      return;
    }
  }

  const fullName = sanitizePlainString(req.body?.fullName, 100);
  const emailCheck = validateEmailStrict(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!fullName || fullName.length < 2) {
    res.status(400).json({ error: 'Operator full name must be at least 2 characters.' });
    return;
  }
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({
      error: 'Temporary password must be at least 8 characters and include letters and numbers.',
    });
    return;
  }

  const existing = await User.findOne({ email: emailCheck.normalized }).lean();
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const operator = await User.create({
    fullName,
    email: emailCheck.normalized,
    passwordHash,
    role: 'Certificate Operator',
    organizationId: org._id,
    isActive: true,
    isEmailVerified: true,
  });

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'OPERATOR_CREATED',
    targetType: 'User',
    targetId: String(operator._id),
    summary: `Added Certificate Operator ${operator.email}.`,
  });

  res.status(201).json({
    operator: {
      _id: String(operator._id),
      fullName: operator.fullName,
      email: operator.email,
      role: operator.role,
      isActive: operator.isActive,
      createdAt: operator.createdAt,
    },
  });
}

export async function toggleOrgOperator(req: AuthenticatedRequest, res: Response): Promise<void> {
  const target = await User.findOne({
    _id: req.params.id,
    organizationId: req.authUser!.organizationId,
  });
  if (!target) {
    res.status(404).json({ error: 'Operator account not found in your organization.' });
    return;
  }
  if (String(target._id) === req.authUser!.userId) {
    res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
    return;
  }

  target.isActive = Boolean(req.body?.isActive);
  if (!target.isActive) {
    target.tokenVersion += 1;
  }
  await target.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: req.authUser!.organizationId,
    action: 'OPERATOR_TOGGLED',
    targetType: 'User',
    targetId: String(target._id),
    summary: `${target.isActive ? 'Activated' : 'Deactivated'} operator ${target.email}.`,
  });

  res.json({
    operator: {
      _id: String(target._id),
      fullName: target.fullName,
      email: target.email,
      role: target.role,
      isActive: target.isActive,
    },
  });
}

export async function listOrgDisputes(req: AuthenticatedRequest, res: Response): Promise<void> {
  const disputes = await DisputeReport.find({
    organizationId: req.authUser!.organizationId,
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ disputes });
}

export async function updateOrgDispute(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = sanitizePlainString(req.body?.status, 40);
  const resolutionNote = sanitizePlainString(req.body?.resolutionNote, 500);
  if (!['Open', 'Under Review', 'Resolved', 'Dismissed'].includes(status)) {
    res.status(400).json({ error: 'Invalid dispute status.' });
    return;
  }

  const dispute = await DisputeReport.findOne({
    _id: req.params.id,
    organizationId: req.authUser!.organizationId,
  });
  if (!dispute) {
    res.status(404).json({ error: 'Dispute report not found.' });
    return;
  }

  dispute.status = status as 'Open' | 'Under Review' | 'Resolved' | 'Dismissed';
  dispute.resolutionNote = resolutionNote;
  await dispute.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: req.authUser!.organizationId,
    action: 'DISPUTE_RESOLVED',
    targetType: 'DisputeReport',
    targetId: String(dispute._id),
    summary: `Updated dispute for ${dispute.certificateId} to ${status}.`,
  });

  res.json({ dispute });
}

export async function listOrgNotifications(req: AuthenticatedRequest, res: Response): Promise<void> {
  const logs = await NotificationLog.find({
    organizationId: req.authUser!.organizationId,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ notifications: logs });
}
