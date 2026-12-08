import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { escapeRegex, sanitizePlainString } from '../config/packages.ts';
import type { AuthenticatedRequest } from '../middlewares/index.ts';
import {
  AuditLog,
  Certificate,
  DisputeReport,
  NotificationLog,
  Organization,
  OtpVerification,
  PaymentOrder,
  SecurityLockout,
  User,
  VerificationEvent,
  WalletRequest,
} from '../models/index.ts';
import { generateNumericOtp, hashOtpCode } from '../services/crypto.service.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';

export async function getAdminOverview(_req: Request, res: Response): Promise<void> {
  const [orgs, totalCerts, revokedCerts, verifications, openDisputes] = await Promise.all([
    Organization.find().lean(),
    Certificate.countDocuments(),
    Certificate.countDocuments({ status: 'Revoked' }),
    VerificationEvent.countDocuments(),
    DisputeReport.countDocuments({ status: { $in: ['Open', 'Under Review'] } }),
  ]);

  const pendingOrgs = orgs.filter((o) => o.status === 'Pending').length;
  const approvedOrgs = orgs.filter((o) => o.status === 'Approved').length;
  const suspendedOrgs = orgs.filter((o) => o.status === 'Suspended').length;

  res.json({
    stats: {
      totalOrganizations: orgs.length,
      pendingOrgs,
      approvedOrgs,
      suspendedOrgs,
      totalCertificates: totalCerts,
      revokedCertificates: revokedCerts,
      totalVerifications: verifications,
      openDisputes,
    },
  });
}

export async function listAdminOrganizations(req: Request, res: Response): Promise<void> {
  const statusFilter = sanitizePlainString(req.query.status, 30);
  const query: Record<string, unknown> = {};
  if (statusFilter && statusFilter !== 'All') {
    query.status = statusFilter;
  }
  const orgs = await Organization.find(query).sort({ createdAt: -1 }).lean();
  res.json({ organizations: orgs });
}

export async function updateOrganizationStatus(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const nextStatus = sanitizePlainString(req.body?.status, 30);
  const reason = sanitizePlainString(req.body?.reason, 300);

  if (!['Approved', 'Rejected', 'Suspended', 'Pending'].includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid organization status.' });
    return;
  }
  if ((nextStatus === 'Rejected' || nextStatus === 'Suspended') && reason.length < 4) {
    res.status(400).json({
      error: 'Provide a clear reason when rejecting or suspending an organization.',
    });
    return;
  }

  const org = await Organization.findById(req.params.id);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const prevStatus = org.status;
  org.status = nextStatus as 'Pending' | 'Approved' | 'Rejected' | 'Suspended';
  org.rejectionReason = nextStatus === 'Approved' ? '' : reason;
  await org.save();

  const actionMap: Record<string, string> = {
    Approved: 'ORG_APPROVED',
    Rejected: 'ORG_REJECTED',
    Suspended: 'ORG_SUSPENDED',
    Pending: 'ORG_REOPENED',
  };

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: actionMap[nextStatus] || 'ORG_STATUS_CHANGED',
    targetType: 'Organization',
    targetId: String(org._id),
    summary: `Changed ${org.name} status from ${prevStatus} to ${nextStatus}${reason ? `: ${reason}` : '.'}`,
    before: { status: prevStatus },
    after: { status: nextStatus, reason },
  });

  await dispatchTransactionalEmail({
    recipientEmail: org.contactEmail,
    organizationId: org._id,
    template: `ORG_${nextStatus.toUpperCase()}`,
    subject: `CertiShield Organization Status: ${nextStatus}`,
    textBody: `Your organization ${org.name} status is now ${nextStatus}. ${reason || ''}`,
    bodySummary: `Organization ${org.name} updated to ${nextStatus}.`,
  });

  res.json({ organization: org });
}

export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  const action = sanitizePlainString(req.query.action, 60);
  const q = sanitizePlainString(req.query.q, 80);
  const query: Record<string, unknown> = {};
  if (action && action !== 'All') {
    query.action = action;
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    query.$or = [{ actorEmail: regex }, { targetId: regex }, { summary: regex }];
  }
  const logs = await AuditLog.find(query).sort({ createdAt: -1 }).limit(150).lean();
  res.json({ auditLogs: logs });
}

export async function listAdminDisputes(_req: Request, res: Response): Promise<void> {
  const disputes = await DisputeReport.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ disputes });
}

export async function updateAdminDispute(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const status = sanitizePlainString(req.body?.status, 40);
  const resolutionNote = sanitizePlainString(req.body?.resolutionNote, 500);
  if (!['Open', 'Under Review', 'Resolved', 'Dismissed'].includes(status)) {
    res.status(400).json({ error: 'Invalid dispute status.' });
    return;
  }

  const dispute = await DisputeReport.findById(req.params.id);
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
    organizationId: dispute.organizationId,
    action: 'DISPUTE_RESOLVED',
    targetType: 'DisputeReport',
    targetId: String(dispute._id),
    summary: `System Admin set dispute for ${dispute.certificateId} to ${status}.`,
  });

  res.json({ dispute });
}

export async function listAdminNotifications(_req: Request, res: Response): Promise<void> {
  const notifications = await NotificationLog.find().sort({ createdAt: -1 }).limit(80).lean();
  res.json({ notifications });
}

export async function deleteOrganization(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const org = await Organization.findById(req.params.id).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const [certsRes, verifRes, disputesRes, paymentsRes, walletRes, notifRes, usersRes] =
    await Promise.all([
      Certificate.deleteMany({ organizationId: org._id }),
      VerificationEvent.deleteMany({ organizationId: org._id }),
      DisputeReport.deleteMany({ organizationId: org._id }),
      PaymentOrder.deleteMany({ organizationId: org._id }),
      WalletRequest.deleteMany({ organizationId: org._id }),
      NotificationLog.deleteMany({ organizationId: org._id }),
      User.deleteMany({ organizationId: org._id, role: { $ne: 'System Administrator' } }),
    ]);

  await Organization.deleteOne({ _id: org._id });

  const deletedCounts = {
    certificates: certsRes.deletedCount || 0,
    verifications: verifRes.deletedCount || 0,
    disputes: disputesRes.deletedCount || 0,
    paymentOrders: paymentsRes.deletedCount || 0,
    walletRequests: walletRes.deletedCount || 0,
    notifications: notifRes.deletedCount || 0,
    users: usersRes.deletedCount || 0,
  };

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'ORG_DELETED',
    targetType: 'Organization',
    targetId: String(org._id),
    summary: `Permanently deleted organization ${org.name} (${org.domain}) and all associated records.`,
    after: deletedCounts,
  });

  res.json({
    message: `Organization ${org.name} and all associated records were deleted.`,
    deletedOrganizationId: String(org._id),
    deletedCounts,
  });
}

export async function exportSystemBackup(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const [
    organizations,
    users,
    certificates,
    paymentOrders,
    walletRequests,
    disputes,
    auditLogs,
    notifications,
  ] = await Promise.all([
    Organization.find().lean(),
    User.find().select('-passwordHash').lean(),
    Certificate.find().lean(),
    PaymentOrder.find().lean(),
    WalletRequest.find().lean(),
    DisputeReport.find().lean(),
    AuditLog.find().sort({ createdAt: -1 }).limit(1000).lean(),
    NotificationLog.find().sort({ createdAt: -1 }).limit(500).lean(),
  ]);

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'SYSTEM_BACKUP_EXPORTED',
    targetType: 'System',
    targetId: 'database',
    summary: `Exported full JSON platform backup (${organizations.length} orgs, ${certificates.length} certificates).`,
  });

  res.json({
    exportedAt: new Date().toISOString(),
    exportedBy: req.authUser!.email,
    counts: {
      organizations: organizations.length,
      users: users.length,
      certificates: certificates.length,
      paymentOrders: paymentOrders.length,
      walletRequests: walletRequests.length,
      disputes: disputes.length,
    },
    data: {
      organizations,
      users,
      certificates,
      paymentOrders,
      walletRequests,
      disputes,
      auditLogs,
      notifications,
    },
  });
}

export async function requestSystemResetOtp(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const adminId = req.authUser?.userId;
  if (!adminId || req.authUser?.role !== 'System Administrator') {
    res.status(403).json({ error: 'Only the top-level System Administrator can authorize a reset.' });
    return;
  }

  const adminUser = await User.findById(adminId).lean();
  if (!adminUser || !adminUser.isActive || adminUser.role !== 'System Administrator') {
    res.status(403).json({ error: 'Active System Administrator account is required.' });
    return;
  }

  const otpCode = generateNumericOtp();
  await OtpVerification.deleteMany({ email: adminUser.email, purpose: 'system_reset' });
  await OtpVerification.create({
    email: adminUser.email,
    purpose: 'system_reset',
    codeHash: hashOtpCode(otpCode),
    attempts: 0,
    verified: false,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const dispatchResult = await dispatchTransactionalEmail({
    recipientEmail: adminUser.email,
    template: 'SYSTEM_RESET_OTP',
    subject: `CertiShield Security Reset Code: ${otpCode}`,
    textBody:
      `Your 6-digit security verification code for full platform data reset is: ${otpCode}\n\n` +
      `This code expires in 10 minutes. If you did not request a full reset, secure your administrator account immediately.`,
    bodySummary: `Dispatched 6-digit security reset verification code to ${adminUser.email}.`,
  });

  res.json({
    message: `A 6-digit security code has been sent to ${adminUser.email}.`,
    deliveryMode: dispatchResult.status,
  });
}

export async function resetSystemData(req: AuthenticatedRequest, res: Response): Promise<void> {
  const adminId = req.authUser?.userId;
  if (!adminId || req.authUser?.role !== 'System Administrator') {
    res.status(403).json({ error: 'Only the top-level System Administrator can reset system data.' });
    return;
  }

  const lockoutKey = `reset:${adminId}`;
  const failureEntry = await SecurityLockout.findOne({ key: lockoutKey }).lean();
  if (failureEntry?.lockedUntil && new Date(failureEntry.lockedUntil).getTime() > Date.now()) {
    const minutesLeft = Math.ceil(
      (new Date(failureEntry.lockedUntil).getTime() - Date.now()) / 60000
    );
    res.status(429).json({
      error: `Too many invalid verification attempts. Try again in ${minutesLeft} minute(s).`,
    });
    return;
  }

  const otpCode = sanitizePlainString(req.body?.otpCode, 12);
  if (!/^\d{6}$/.test(otpCode)) {
    res.status(400).json({
      error: 'Request and enter the 6-digit email verification code first.',
    });
    return;
  }

  const rawInput =
    typeof req.body?.securityPassword === 'string'
      ? req.body.securityPassword
      : typeof req.body?.reversedPassword === 'string'
        ? req.body.reversedPassword
        : '';
  if (!rawInput || rawInput.length > 200) {
    res.status(400).json({
      error: 'Enter your System Administrator password to authorize this reset.',
    });
    return;
  }

  const adminUser = await User.findById(adminId).select('+passwordHash');
  if (!adminUser || !adminUser.isActive || adminUser.role !== 'System Administrator') {
    res.status(403).json({ error: 'Active System Administrator account is required.' });
    return;
  }

  const otpRecord = await OtpVerification.findOne({
    email: adminUser.email,
    purpose: 'system_reset',
  });
  if (!otpRecord || otpRecord.expiresAt.getTime() < Date.now()) {
    res.status(400).json({
      error: 'Email verification code has expired or was not requested. Request a new code.',
    });
    return;
  }
  if (otpRecord.attempts >= 5) {
    res.status(429).json({ error: 'Too many invalid OTP attempts. Request a new security code.' });
    return;
  }
  if (otpRecord.codeHash !== hashOtpCode(otpCode)) {
    otpRecord.attempts += 1;
    await otpRecord.save();
    res.status(403).json({ error: 'Incorrect 6-digit email verification code.' });
    return;
  }

  // Verify the submitted secret against the admin's stored bcrypt password hash
  const candidateOriginalPassword = Array.from(rawInput).reverse().join('');
  const passwordMatches = await bcrypt.compare(candidateOriginalPassword, adminUser.passwordHash);

  if (!passwordMatches) {
    const nextCount = (failureEntry?.count || 0) + 1;
    const lockUntilDate = nextCount >= 5 ? new Date(Date.now() + 10 * 60 * 1000) : null;
    await SecurityLockout.findOneAndUpdate(
      { key: lockoutKey },
      {
        $set: {
          scope: 'system_reset',
          count: nextCount,
          lockedUntil: lockUntilDate,
          expiresAt: new Date(Date.now() + 20 * 60 * 1000),
        },
      },
      { upsert: true, new: true }
    );

    await AuditLog.create({
      actorUserId: adminUser._id,
      actorEmail: adminUser.email,
      actorRole: adminUser.role,
      action: 'SYSTEM_RESET_DENIED',
      targetType: 'System',
      targetId: 'database',
      summary: 'Rejected full database reset attempt due to incorrect administrator password.',
    });

    res.status(403).json({
      error: 'Security verification failed. Incorrect System Administrator password.',
    });
    return;
  }

  await SecurityLockout.deleteOne({ key: lockoutKey });

  const [
    certsRes,
    verificationsRes,
    disputesRes,
    paymentsRes,
    walletReqRes,
    notificationsRes,
    otpsRes,
    auditRes,
    usersRes,
    orgsRes,
  ] = await Promise.all([
    Certificate.deleteMany({}),
    VerificationEvent.deleteMany({}),
    DisputeReport.deleteMany({}),
    PaymentOrder.deleteMany({}),
    WalletRequest.deleteMany({}),
    NotificationLog.deleteMany({}),
    OtpVerification.deleteMany({}),
    AuditLog.deleteMany({}),
    User.deleteMany({ role: { $ne: 'System Administrator' } }),
    Organization.deleteMany({}),
  ]);

  await AuditLog.create({
    actorUserId: adminUser._id,
    actorEmail: adminUser.email,
    actorRole: adminUser.role,
    action: 'SYSTEM_DATABASE_RESET',
    targetType: 'System',
    targetId: 'database',
    summary:
      'System Administrator completed security verification and wiped all organization, credential, payment, and log records.',
    after: {
      organizations: orgsRes.deletedCount || 0,
      users: usersRes.deletedCount || 0,
      certificates: certsRes.deletedCount || 0,
      verifications: verificationsRes.deletedCount || 0,
      disputes: disputesRes.deletedCount || 0,
      paymentOrders: paymentsRes.deletedCount || 0,
      walletRequests: walletReqRes.deletedCount || 0,
      notifications: notificationsRes.deletedCount || 0,
      otps: otpsRes.deletedCount || 0,
      auditLogs: auditRes.deletedCount || 0,
    },
  });

  res.json({
    message:
      'All organizations, accounts, certificates, payments, and operational logs have been permanently deleted.',
    deletedCounts: {
      organizations: orgsRes.deletedCount || 0,
      users: usersRes.deletedCount || 0,
      certificates: certsRes.deletedCount || 0,
      verifications: verificationsRes.deletedCount || 0,
      disputes: disputesRes.deletedCount || 0,
      paymentOrders: paymentsRes.deletedCount || 0,
      walletRequests: walletReqRes.deletedCount || 0,
      notifications: notificationsRes.deletedCount || 0,
      otps: otpsRes.deletedCount || 0,
      auditLogs: auditRes.deletedCount || 0,
    },
  });
}
