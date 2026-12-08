import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { getPackageTier, sanitizePlainString, validateEmailStrict } from '../config/packages.ts';
import {
  clearAuthSessionCookie,
  setAuthSessionCookie,
  signAuthToken,
  type AuthenticatedRequest,
} from '../middlewares/index.ts';
import {
  AuditLog,
  Organization,
  OtpVerification,
  SecurityLockout,
  User,
} from '../models/index.ts';
import { generateNumericOtp, hashOtpCode } from '../services/crypto.service.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';

export async function getBootstrapStatus(_req: Request, res: Response): Promise<void> {
  const adminCount = await User.countDocuments({ role: 'System Administrator' });
  res.json({
    needsAdminSetup: adminCount === 0,
    requiresPasscode: Boolean(process.env.SYSTEM_ADMIN_PASSCODE?.trim()),
  });
}

export async function bootstrapSystemAdmin(req: Request, res: Response): Promise<void> {
  const existingAdmins = await User.countDocuments({ role: 'System Administrator' });
  if (existingAdmins > 0) {
    res.status(409).json({
      error: 'System Administrator has already been configured. Please sign in normally.',
    });
    return;
  }

  const fullName = sanitizePlainString(req.body?.fullName, 100);
  const emailCheck = validateEmailStrict(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!fullName || fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({
      error: 'Password must be at least 8 characters and include both letters and numbers.',
    });
    return;
  }

  const envPasscode = process.env.SYSTEM_ADMIN_PASSCODE?.trim();
  if (envPasscode && passcode !== envPasscode) {
    res.status(403).json({ error: 'Invalid System Administrator setup passcode.' });
    return;
  }

  const duplicateUser = await User.findOne({ email: emailCheck.normalized }).lean();
  if (duplicateUser) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const adminUser = await User.create({
    fullName,
    email: emailCheck.normalized,
    passwordHash,
    role: 'System Administrator',
    organizationId: null,
    isActive: true,
    isEmailVerified: true,
    tokenVersion: 0,
    lastLoginAt: new Date(),
  });

  await AuditLog.create({
    actorUserId: adminUser._id,
    actorEmail: adminUser.email,
    actorRole: adminUser.role,
    action: 'SYSTEM_ADMIN_CLAIMED',
    targetType: 'User',
    targetId: String(adminUser._id),
    summary: `Initial System Administrator account claimed for ${adminUser.email}.`,
  });

  const token = signAuthToken({
    userId: String(adminUser._id),
    email: adminUser.email,
    fullName: adminUser.fullName,
    role: 'System Administrator',
    organizationId: null,
    tokenVersion: adminUser.tokenVersion,
  });
  setAuthSessionCookie(req, res, token, 'System Administrator');

  res.status(201).json({
    token,
    user: {
      id: String(adminUser._id),
      fullName: adminUser.fullName,
      email: adminUser.email,
      role: adminUser.role,
      organizationId: null,
    },
    organization: null,
  });
}

export async function requestRegisterOtp(req: Request, res: Response): Promise<void> {
  const organizationName = sanitizePlainString(req.body?.organizationName, 140);
  const domainRaw = sanitizePlainString(req.body?.domain, 120).toLowerCase();
  const fullName = sanitizePlainString(req.body?.fullName, 100);
  const emailCheck = validateEmailStrict(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const country = sanitizePlainString(req.body?.country, 80);
  const registrationNumber = sanitizePlainString(req.body?.registrationNumber, 80);
  const packageTier = getPackageTier(req.body?.packageTier).id;

  if (!organizationName || organizationName.length < 3) {
    res.status(400).json({ error: 'Organization name must be at least 3 characters.' });
    return;
  }
  if (!domainRaw || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domainRaw)) {
    res.status(400).json({
      error: 'Enter a valid institutional domain (for example, university.edu).',
    });
    return;
  }
  if (!fullName || fullName.length < 2) {
    res.status(400).json({ error: 'Administrator full name must be at least 2 characters.' });
    return;
  }
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({
      error: 'Password must be at least 8 characters and contain both letters and numbers.',
    });
    return;
  }

  const slug = organizationName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const [existingUser, existingOrg] = await Promise.all([
    User.findOne({ email: emailCheck.normalized }).lean(),
    Organization.findOne({
      $or: [{ slug }, { domain: domainRaw }, { contactEmail: emailCheck.normalized }],
    }).lean(),
  ]);

  if (existingUser) {
    res.status(409).json({
      error: 'An account with this email address is already registered.',
    });
    return;
  }
  if (existingOrg) {
    res.status(409).json({
      error: 'An organization with this name, domain, or contact email already exists.',
    });
    return;
  }

  const otpCode = generateNumericOtp();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await OtpVerification.deleteMany({ email: emailCheck.normalized, purpose: 'register' });
  await OtpVerification.create({
    email: emailCheck.normalized,
    purpose: 'register',
    codeHash: hashOtpCode(otpCode),
    attempts: 0,
    verified: false,
    expiresAt,
  });

  await dispatchTransactionalEmail({
    recipientEmail: emailCheck.normalized,
    template: 'OTP_REGISTER',
    subject: `CertiShield Registration Verification Code: ${otpCode}`,
    textBody: `Hello ${fullName},\n\nYour CertiShield verification code for registering ${organizationName} (${packageTier}) is: ${otpCode}\n\nThis code expires in 10 minutes. Do not share it with anyone.`,
    bodySummary: `Registration verification code dispatched for ${organizationName} (${country || 'Global'}, Reg: ${registrationNumber || 'N/A'})`,
  });

  res.json({
    message: 'A 6-digit verification code has been sent to your email address.',
    email: emailCheck.normalized,
    expiresInSeconds: 600,
  });
}

export async function completeRegister(req: Request, res: Response): Promise<void> {
  const organizationName = sanitizePlainString(req.body?.organizationName, 140);
  const domainRaw = sanitizePlainString(req.body?.domain, 120).toLowerCase();
  const fullName = sanitizePlainString(req.body?.fullName, 100);
  const emailCheck = validateEmailStrict(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const otpCode = sanitizePlainString(req.body?.otpCode, 12);
  const country = sanitizePlainString(req.body?.country, 80);
  const registrationNumber = sanitizePlainString(req.body?.registrationNumber, 80);
  const website = sanitizePlainString(req.body?.website, 200);
  const description = sanitizePlainString(req.body?.description, 500);
  const tier = getPackageTier(req.body?.packageTier);

  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (!/^\d{6}$/.test(otpCode)) {
    res.status(400).json({ error: 'Enter the 6-digit numeric verification code sent to your email.' });
    return;
  }
  if (!organizationName || organizationName.length < 3 || !domainRaw || !fullName) {
    res.status(400).json({ error: 'Complete all required organization and administrator fields.' });
    return;
  }
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({
      error: 'Password must be at least 8 characters and include both letters and numbers.',
    });
    return;
  }

  const otpRecord = await OtpVerification.findOne({
    email: emailCheck.normalized,
    purpose: 'register',
  });

  if (!otpRecord || otpRecord.expiresAt.getTime() < Date.now()) {
    res.status(400).json({
      error: 'Verification code has expired or was not requested. Request a new code.',
    });
    return;
  }
  if (otpRecord.attempts >= 5) {
    res.status(429).json({
      error: 'Too many invalid verification attempts. Please request a fresh code.',
    });
    return;
  }

  if (otpRecord.codeHash !== hashOtpCode(otpCode)) {
    otpRecord.attempts += 1;
    await otpRecord.save();
    res.status(400).json({
      error: `Incorrect verification code. ${Math.max(0, 5 - otpRecord.attempts)} attempt(s) remaining.`,
    });
    return;
  }

  const slug = organizationName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const [existingUser, existingOrg] = await Promise.all([
    User.findOne({ email: emailCheck.normalized }).lean(),
    Organization.findOne({
      $or: [{ slug }, { domain: domainRaw }, { contactEmail: emailCheck.normalized }],
    }).lean(),
  ]);

  if (existingUser || existingOrg) {
    res.status(409).json({ error: 'This organization or email is already registered.' });
    return;
  }

  await OtpVerification.deleteMany({ email: emailCheck.normalized, purpose: 'register' });

  const starterTier = getPackageTier('Starter 20');
  const requestedPaidTier = tier.id !== 'Starter 20' && tier.id !== 'Starter 50' ? tier.id : '';

  const org = await Organization.create({
    name: organizationName,
    slug,
    domain: domainRaw,
    contactEmail: emailCheck.normalized,
    website: website || `https://${domainRaw}`,
    country,
    registrationNumber,
    description,
    status: 'Pending',
    packageTier: starterTier.id,
    certificateQuota: starterTier.quota,
    certificatesUsed: 0,
    isUnlimited: false,
    pendingRequestedTier: requestedPaidTier,
  });

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    fullName,
    email: emailCheck.normalized,
    passwordHash,
    role: 'Organization Administrator',
    organizationId: org._id,
    isActive: true,
    isEmailVerified: true,
    tokenVersion: 0,
    lastLoginAt: new Date(),
  });

  await AuditLog.create({
    actorUserId: user._id,
    actorEmail: user.email,
    actorRole: user.role,
    organizationId: org._id,
    action: 'ORG_REGISTERED',
    targetType: 'Organization',
    targetId: String(org._id),
    summary: `Registered ${org.name} (${starterTier.id} trial${requestedPaidTier ? `, requested ${requestedPaidTier}` : ''}) after email verification. Status: Pending.`,
  });

  await dispatchTransactionalEmail({
    recipientEmail: user.email,
    organizationId: org._id,
    template: 'ORG_REGISTERED',
    subject: `Welcome to CertiShield — ${org.name} Pending Verification`,
    textBody: `Your organization ${org.name} has been registered on the Starter 20 trial (20 certificate credits) and is awaiting System Administrator approval.${requestedPaidTier ? ` Complete payment for ${requestedPaidTier} from Credits & Billing once signed in to unlock full credits.` : ''}`,
    bodySummary: `Registration confirmation sent for ${org.name}.`,
  });

  const token = signAuthToken({
    userId: String(user._id),
    email: user.email,
    fullName: user.fullName,
    role: 'Organization Administrator',
    organizationId: String(org._id),
    tokenVersion: user.tokenVersion,
  });
  setAuthSessionCookie(req, res, token, 'Organization Administrator');

  res.status(201).json({
    token,
    user: {
      id: String(user._id),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      organizationId: String(org._id),
      isEmailVerified: user.isEmailVerified,
    },
    organization: org,
  });
}

export async function loginUser(req: Request, res: Response): Promise<void> {
  const emailCheck = validateEmailStrict(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const portalScope = req.body?.portalScope === 'admin' ? 'admin' : 'organization';

  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (!password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  const lockoutKey = `login:${emailCheck.normalized}`;
  const failRecord = await SecurityLockout.findOne({ key: lockoutKey }).lean();
  if (failRecord?.lockedUntil && new Date(failRecord.lockedUntil).getTime() > Date.now()) {
    const minsLeft = Math.ceil(
      (new Date(failRecord.lockedUntil).getTime() - Date.now()) / 60000
    );
    res.status(429).json({
      error: `Account temporarily locked after repeated failed attempts. Try again in ${minsLeft} minute(s).`,
    });
    return;
  }

  const user = await User.findOne({ email: emailCheck.normalized });
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({
      error: 'Your user account has been deactivated by your Organization Administrator.',
    });
    return;
  }

  const validPassword = await bcrypt.compare(password, user.passwordHash);
  if (!validPassword) {
    const nextCount = (failRecord?.count || 0) + 1;
    const lockUntilDate = nextCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await SecurityLockout.findOneAndUpdate(
      { key: lockoutKey },
      {
        $set: {
          scope: 'login',
          count: nextCount,
          lockedUntil: lockUntilDate,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      },
      { upsert: true, new: true }
    );
    if (lockUntilDate) {
      await AuditLog.create({
        actorEmail: emailCheck.normalized,
        actorRole: user.role,
        organizationId: user.organizationId,
        action: 'AUTH_LOCKOUT',
        targetType: 'User',
        targetId: String(user._id),
        summary: `Temporary 15-minute lockout triggered after 5 failed sign-in attempts.`,
      });
    }
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  // Enforce portal boundary: System Admin signs in via dedicated unlisted admin portal
  if (portalScope === 'admin' && user.role !== 'System Administrator') {
    res.status(403).json({ error: 'Invalid administrator credentials.' });
    return;
  }
  if (portalScope === 'organization' && user.role === 'System Administrator') {
    res.status(403).json({
      error: 'Invalid email or password for the Organization Issuer Portal.',
    });
    return;
  }

  await SecurityLockout.deleteOne({ key: lockoutKey });
  user.lastLoginAt = new Date();
  await user.save();

  const org = user.organizationId
    ? await Organization.findById(user.organizationId).lean()
    : null;

  await AuditLog.create({
    actorUserId: user._id,
    actorEmail: user.email,
    actorRole: user.role,
    organizationId: user.organizationId,
    action: 'AUTH_LOGIN',
    targetType: 'User',
    targetId: String(user._id),
    summary: `Signed in as ${user.role}.`,
  });

  const role = user.role as
    | 'System Administrator'
    | 'Organization Administrator'
    | 'Certificate Operator';
  const token = signAuthToken({
    userId: String(user._id),
    email: user.email,
    fullName: user.fullName,
    role,
    organizationId: user.organizationId ? String(user.organizationId) : null,
    tokenVersion: user.tokenVersion,
  });
  setAuthSessionCookie(req, res, token, role);

  res.json({
    token,
    user: {
      id: String(user._id),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId ? String(user.organizationId) : null,
      isEmailVerified: user.isEmailVerified,
    },
    organization: org,
  });
}

export async function logoutUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const scope =
    req.query?.portal === 'admin'
      ? 'admin'
      : req.query?.portal === 'organization'
        ? 'organization'
        : req.authUser?.role === 'System Administrator'
          ? 'admin'
          : 'organization';

  if (req.authUser) {
    await User.findByIdAndUpdate(req.authUser.userId, { $inc: { tokenVersion: 1 } });
    await AuditLog.create({
      actorUserId: req.authUser.userId,
      actorEmail: req.authUser.email,
      actorRole: req.authUser.role,
      organizationId: req.authUser.organizationId,
      action: 'AUTH_LOGOUT',
      targetType: 'User',
      targetId: req.authUser.userId,
      summary: `Signed out and invalidated session token.`,
    });
  }
  clearAuthSessionCookie(req, res, scope);
  res.json({ message: 'Signed out successfully.' });
}

export async function getCurrentUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = await User.findById(req.authUser!.userId).select('-passwordHash').lean();
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const org = user.organizationId
    ? await Organization.findById(user.organizationId).lean()
    : null;

  res.json({
    user: {
      id: String(user._id),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId ? String(user.organizationId) : null,
      isEmailVerified: user.isEmailVerified,
    },
    organization: org,
  });
}

export async function requestPasswordResetOtp(req: Request, res: Response): Promise<void> {
  const emailCheck = validateEmailStrict(req.body?.email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }

  const user = await User.findOne({ email: emailCheck.normalized }).lean();
  if (!user) {
    res.json({
      message: 'If an account matches this email, a verification code has been sent to your inbox.',
    });
    return;
  }

  const otpCode = generateNumericOtp();
  await OtpVerification.deleteMany({ email: emailCheck.normalized, purpose: 'password_reset' });
  await OtpVerification.create({
    email: emailCheck.normalized,
    purpose: 'password_reset',
    codeHash: hashOtpCode(otpCode),
    attempts: 0,
    verified: false,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  await dispatchTransactionalEmail({
    recipientEmail: emailCheck.normalized,
    organizationId: user.organizationId,
    template: 'OTP_RESET',
    subject: `CertiShield Password Reset Code: ${otpCode}`,
    textBody: `Your CertiShield password reset code is: ${otpCode}. It expires in 10 minutes.`,
    bodySummary: `Password reset code dispatched for ${emailCheck.normalized}.`,
  });

  res.json({
    message: 'If an account matches this email, a verification code has been sent to your inbox.',
  });
}

export async function completePasswordReset(req: Request, res: Response): Promise<void> {
  const emailCheck = validateEmailStrict(req.body?.email);
  const otpCode = sanitizePlainString(req.body?.otpCode, 12);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (!/^\d{6}$/.test(otpCode)) {
    res.status(400).json({ error: 'Enter the 6-digit verification code.' });
    return;
  }
  if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    res.status(400).json({
      error: 'New password must be at least 8 characters and include both letters and numbers.',
    });
    return;
  }

  const otpRecord = await OtpVerification.findOne({
    email: emailCheck.normalized,
    purpose: 'password_reset',
  });
  if (!otpRecord || otpRecord.expiresAt.getTime() < Date.now()) {
    res.status(400).json({ error: 'Verification code has expired or is invalid.' });
    return;
  }
  if (otpRecord.attempts >= 5) {
    res.status(429).json({ error: 'Too many invalid attempts. Request a new code.' });
    return;
  }
  if (otpRecord.codeHash !== hashOtpCode(otpCode)) {
    otpRecord.attempts += 1;
    await otpRecord.save();
    res.status(400).json({ error: 'Incorrect verification code.' });
    return;
  }

  const user = await User.findOne({ email: emailCheck.normalized });
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.tokenVersion += 1;
  await user.save();
  await OtpVerification.deleteMany({ email: emailCheck.normalized, purpose: 'password_reset' });

  await AuditLog.create({
    actorUserId: user._id,
    actorEmail: user.email,
    actorRole: user.role,
    organizationId: user.organizationId,
    action: 'PASSWORD_RESET',
    targetType: 'User',
    targetId: String(user._id),
    summary: `Password reset via verified email code.`,
  });

  res.json({ message: 'Password updated successfully. You may now sign in.' });
}
