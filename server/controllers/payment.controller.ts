import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  getPackageTier,
  PACKAGE_TIERS,
  sanitizePlainString,
  validateEmailStrict,
} from '../config/packages.ts';
import type { AuthenticatedRequest } from '../middlewares/index.ts';
import {
  AuditLog,
  Organization,
  PaymentOrder,
  PaymentSettings,
  User,
  WalletRequest,
} from '../models/index.ts';
import { dispatchTransactionalEmail } from '../services/email.service.ts';
import {
  buildLocalPaymentQrPayload,
  renderPaymentQrDataUrl,
  sanitizeRasterQrDataUrl,
} from '../services/payment-qr.service.ts';

function getPaddleCredentials(): {
  apiKey: string;
  clientToken: string;
  environment: 'sandbox' | 'production';
  baseUrl: string;
} {
  const apiKey = process.env.PADDLE_API_KEY?.trim() || '';
  const clientToken = process.env.PADDLE_CLIENT_TOKEN?.trim() || '';
  const environment =
    process.env.PADDLE_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';
  const baseUrl =
    environment === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
  return { apiKey, clientToken, environment, baseUrl };
}

export function isPaddleConfigured(): boolean {
  const { apiKey, clientToken } = getPaddleCredentials();
  return Boolean(apiKey && clientToken);
}

function getRazorpayCredentials(): { keyId: string; keySecret: string; currency: string } {
  return {
    keyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || '',
    currency: (process.env.RAZORPAY_CURRENCY?.trim() || 'INR').toUpperCase(),
  };
}

export function isRazorpayConfigured(): boolean {
  const { keyId, keySecret } = getRazorpayCredentials();
  return Boolean(keyId && keySecret);
}

function generateOrderRef(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${year}-${suffix}`;
}

function sanitizeReceiptImageDataUrl(raw: unknown): { valid: boolean; value: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: '' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  if (trimmed.length > 1_600_000) {
    return { valid: false, value: '' };
  }
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return { valid: false, value: '' };
  }
  return { valid: true, value: trimmed };
}

async function getOrCreatePaymentSettings() {
  let settings = await PaymentSettings.findOne({ key: 'default' });
  if (!settings) {
    let defaultEmail = process.env.ADMIN_PAYMENT_EMAIL?.trim().toLowerCase() || '';
    if (!defaultEmail) {
      const firstAdmin = await User.findOne({ role: 'System Administrator' })
        .select('email')
        .lean();
      if (firstAdmin?.email) {
        defaultEmail = firstAdmin.email;
      }
    }
    settings = await PaymentSettings.create({
      key: 'default',
      adminContactEmail: defaultEmail,
      paddleEnabled: true,
      razorpayEnabled: true,
      localMethods: [],
    });
  }
  return settings;
}

async function serializeMethodsWithQr(
  methods: Array<{
    methodId: string;
    provider: string;
    accountTitle: string;
    accountNumber: string;
    bankName?: string;
    instructions?: string;
    qrPayload?: string;
    customQrDataUrl?: string;
    isActive?: boolean;
  }>,
  onlyActive: boolean
) {
  const filtered = onlyActive ? methods.filter((m) => m.isActive !== false) : methods;
  return Promise.all(
    filtered.map(async (m) => {
      const payload =
        m.qrPayload ||
        buildLocalPaymentQrPayload({
          provider: m.provider,
          accountTitle: m.accountTitle,
          accountNumber: m.accountNumber,
          bankName: m.bankName,
        });
      const safeCustomImage = sanitizeRasterQrDataUrl(m.customQrDataUrl);
      const qrDataUrl = safeCustomImage || (await renderPaymentQrDataUrl(payload));
      return {
        methodId: m.methodId,
        provider: m.provider,
        accountTitle: m.accountTitle,
        accountNumber: m.accountNumber,
        bankName: m.bankName || '',
        instructions: m.instructions || '',
        isActive: m.isActive !== false,
        qrPayload: payload,
        customQrDataUrl: safeCustomImage,
        qrDataUrl,
      };
    })
  );
}

async function serializeWalletRequest(doc: {
  _id: unknown;
  organizationId: unknown;
  organizationName: string;
  requestedByEmail: string;
  requestedWalletName: string;
  packageTier?: string;
  userMessage?: string;
  status: string;
  adminAccountTitle?: string;
  adminAccountNumber?: string;
  adminBankName?: string;
  adminInstructions?: string;
  qrPayload?: string;
  customQrDataUrl?: string;
  publishedPublicly?: boolean;
  adminNote?: string;
  respondedByEmail?: string;
  respondedAt?: Date | null;
  createdAt?: Date;
}) {
  const safeCustomImage = sanitizeRasterQrDataUrl(doc.customQrDataUrl);
  let qrDataUrl = '';
  if (doc.status === 'Allowed') {
    qrDataUrl =
      safeCustomImage ||
      (doc.qrPayload ? await renderPaymentQrDataUrl(doc.qrPayload) : '');
  }
  return {
    _id: String(doc._id),
    organizationId: String(doc.organizationId),
    organizationName: doc.organizationName,
    requestedByEmail: doc.requestedByEmail,
    requestedWalletName: doc.requestedWalletName,
    packageTier: doc.packageTier || '',
    userMessage: doc.userMessage || '',
    status: doc.status,
    adminAccountTitle: doc.adminAccountTitle || '',
    adminAccountNumber: doc.adminAccountNumber || '',
    adminBankName: doc.adminBankName || '',
    adminInstructions: doc.adminInstructions || '',
    qrPayload: doc.qrPayload || '',
    customQrDataUrl: safeCustomImage,
    qrDataUrl,
    publishedPublicly: Boolean(doc.publishedPublicly),
    adminNote: doc.adminNote || '',
    respondedByEmail: doc.respondedByEmail || '',
    respondedAt: doc.respondedAt || null,
    createdAt: doc.createdAt || new Date(),
  };
}

async function applyVerifiedPackageToOrganization(params: {
  organizationId: unknown;
  packageTier: string;
  creditsToGrant: number;
  grantsUnlimited: boolean;
}) {
  const tier = getPackageTier(params.packageTier);
  const update: Record<string, unknown> = {
    packageTier: tier.id,
    pendingRequestedTier: '',
  };
  if (params.grantsUnlimited || tier.isUnlimited) {
    update.isUnlimited = true;
    return Organization.findByIdAndUpdate(
      params.organizationId,
      { $set: update },
      { new: true }
    );
  }
  return Organization.findByIdAndUpdate(
    params.organizationId,
    {
      $set: update,
      $inc: { certificateQuota: params.creditsToGrant },
    },
    { new: true }
  );
}

// Public: Return active admin-configured payment channels & QR codes
export async function getPublicPaymentMethods(_req: Request, res: Response): Promise<void> {
  const settings = await getOrCreatePaymentSettings();
  const localMethods = await serializeMethodsWithQr(settings.localMethods || [], true);
  const paddle = getPaddleCredentials();
  const paddleConfigured = isPaddleConfigured();
  const paddleEnabled = settings.paddleEnabled !== false;

  res.json({
    paddleEnabled,
    paddleConfigured,
    paddleEnvironment: paddle.environment,
    paddleClientToken: paddleEnabled && paddleConfigured ? paddle.clientToken : '',
    razorpayEnabled: Boolean(settings.razorpayEnabled),
    razorpayConfigured: isRazorpayConfigured(),
    adminContactEmail: settings.adminContactEmail || '',
    localMethods,
  });
}

// Org Admin: List organization's payment / credit renewal orders
export async function listOrgPayments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orders = await PaymentOrder.find({
    organizationId: req.authUser!.organizationId,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ orders });
}

// Org Admin: Create International Paddle Billing Transaction
export async function createPaddleTransaction(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { apiKey, clientToken, environment, baseUrl } = getPaddleCredentials();
  if (!apiKey || !clientToken) {
    res.status(503).json({
      error:
        'International Paddle checkout is not configured on the server yet. Use Local Transfer or contact the administrator.',
    });
    return;
  }

  const settings = await getOrCreatePaymentSettings();
  if (settings.paddleEnabled === false) {
    res.status(403).json({
      error: 'International Paddle checkout is currently disabled by administrator.',
    });
    return;
  }

  const tier = PACKAGE_TIERS.find((p) => p.id === req.body?.packageTier && p.priceMonthly > 0);
  if (!tier) {
    res.status(400).json({ error: 'Select a valid paid credit package.' });
    return;
  }

  const org = await Organization.findById(req.authUser!.organizationId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const orderRef = generateOrderRef();
  const amountCents = String(Math.round(tier.priceMonthly * 100));

  const paddleRes = await fetch(`${baseUrl}/transactions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      items: [
        {
          quantity: 1,
          price: {
            description: tier.isUnlimited
              ? 'Enterprise Unlimited Certificate Issuance License'
              : `${tier.name} (+${tier.quota} Certificate Credits)`,
            name: `CertiShield — ${tier.name}`,
            unit_price: {
              amount: amountCents,
              currency_code: 'USD',
            },
            product: {
              name: `CertiShield ${tier.name}`,
              description: tier.targetAudience,
              tax_category: 'saas',
            },
          },
        },
      ],
      collection_mode: 'automatic',
      custom_data: {
        orderRef,
        organizationId: String(org._id),
        organizationName: org.name,
        packageTier: tier.id,
      },
    }),
  });

  const paddleData = (await paddleRes.json().catch(() => ({}))) as {
    data?: { id?: string; status?: string };
    error?: { detail?: string };
  };

  if (!paddleRes.ok || !paddleData?.data?.id) {
    res.status(502).json({
      error:
        paddleData?.error?.detail || 'Unable to initialize Paddle international payment session.',
    });
    return;
  }

  await PaymentOrder.create({
    orderRef,
    organizationId: org._id,
    organizationName: org.name,
    requestedByUserId: req.authUser!.userId,
    requestedByEmail: req.authUser!.email,
    packageTier: tier.id,
    creditsToGrant: tier.isUnlimited ? 0 : tier.quota,
    grantsUnlimited: tier.isUnlimited,
    amountUsd: tier.priceMonthly,
    amountPkr: tier.pricePkr,
    gateway: 'paddle',
    status: 'Created',
    paddleTransactionId: paddleData.data.id,
  });

  res.status(201).json({
    orderRef,
    paddleTransactionId: paddleData.data.id,
    clientToken,
    environment,
    packageTier: tier.id,
  });
}

// Org Admin: Verify Paddle Transaction directly with Paddle API before granting credits
export async function verifyPaddleTransaction(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { apiKey, baseUrl } = getPaddleCredentials();
  if (!apiKey) {
    res.status(503).json({ error: 'Paddle API key is not configured on server.' });
    return;
  }

  const transactionId = sanitizePlainString(req.body?.transactionId, 120);
  if (!transactionId || !/^txn_[a-zA-Z0-9_-]+$/.test(transactionId)) {
    res.status(400).json({ error: 'Valid Paddle transaction ID is required.' });
    return;
  }

  const pendingOrder = await PaymentOrder.findOne({
    paddleTransactionId: transactionId,
    organizationId: req.authUser!.organizationId,
    gateway: 'paddle',
  }).lean();

  if (!pendingOrder) {
    res.status(404).json({ error: 'Matching Paddle payment order not found.' });
    return;
  }

  if (pendingOrder.status === 'Verified') {
    const org = await Organization.findById(req.authUser!.organizationId).lean();
    res.json({ order: pendingOrder, organization: org });
    return;
  }

  const verifyRes = await fetch(`${baseUrl}/transactions/${encodeURIComponent(transactionId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
  });

  const txnPayload = (await verifyRes.json().catch(() => ({}))) as {
    data?: {
      id?: string;
      status?: string;
      custom_data?: { orderRef?: string };
    };
    error?: { detail?: string };
  };

  if (!verifyRes.ok || !txnPayload?.data) {
    res.status(502).json({
      error: txnPayload?.error?.detail || 'Unable to verify transaction status with Paddle.',
    });
    return;
  }

  const remoteStatus = txnPayload.data.status;
  if (remoteStatus !== 'completed' && remoteStatus !== 'paid') {
    res.status(402).json({
      error: `Paddle transaction is not completed yet (status: ${remoteStatus || 'pending'}).`,
    });
    return;
  }

  if (txnPayload.data.custom_data?.orderRef !== pendingOrder.orderRef) {
    res.status(400).json({ error: 'Paddle transaction order reference mismatch.' });
    return;
  }

  const order = await PaymentOrder.findOneAndUpdate(
    {
      _id: pendingOrder._id,
      status: 'Created',
    },
    {
      $set: {
        status: 'Verified',
        verifiedByEmail: 'Paddle Automated Verification',
        verifiedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!order) {
    const existing = await PaymentOrder.findById(pendingOrder._id).lean();
    const org = await Organization.findById(req.authUser!.organizationId).lean();
    res.json({ order: existing, organization: org });
    return;
  }

  const updatedOrg = await applyVerifiedPackageToOrganization({
    organizationId: order.organizationId,
    packageTier: order.packageTier,
    creditsToGrant: order.creditsToGrant,
    grantsUnlimited: order.grantsUnlimited,
  });

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: order.organizationId,
    action: 'PAYMENT_VERIFIED_PADDLE',
    targetType: 'PaymentOrder',
    targetId: order.orderRef,
    summary: `Verified Paddle international payment (${transactionId}) for ${order.packageTier} (${order.grantsUnlimited ? 'Unlimited credits' : `+${order.creditsToGrant} credits`}).`,
  });

  if (updatedOrg) {
    await dispatchTransactionalEmail({
      recipientEmail: updatedOrg.contactEmail,
      organizationId: updatedOrg._id,
      template: 'PAYMENT_VERIFIED',
      subject: `Credits Activated: ${order.packageTier} (${order.orderRef})`,
      textBody: `Your international payment via Paddle (${transactionId}) has been verified. ${order.grantsUnlimited ? 'Enterprise Unlimited certificate issuance is now active.' : `${order.creditsToGrant} certificate credits have been added to ${updatedOrg.name}.`}`,
      bodySummary: `Paddle payment verified and credits activated for ${updatedOrg.name}.`,
    });
  }

  res.json({ order, organization: updatedOrg });
}

// Org Admin: Create Razorpay Order on server (India UPI / Cards / NetBanking)
export async function createRazorpayOrder(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { keyId, keySecret, currency } = getRazorpayCredentials();
  if (!keyId || !keySecret) {
    res.status(503).json({
      error:
        'Razorpay (India) checkout is not configured on the server yet. Use International (Paddle) or Local Transfer.',
    });
    return;
  }

  const settings = await getOrCreatePaymentSettings();
  if (!settings.razorpayEnabled) {
    res.status(403).json({ error: 'Razorpay (India) checkout is currently disabled by administrator.' });
    return;
  }

  const tier = PACKAGE_TIERS.find((p) => p.id === req.body?.packageTier && p.priceMonthly > 0);
  if (!tier) {
    res.status(400).json({ error: 'Select a valid paid credit package.' });
    return;
  }

  const org = await Organization.findById(req.authUser!.organizationId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const orderRef = generateOrderRef();
  const amountMajor =
    currency === 'INR'
      ? Math.round(tier.priceMonthly * 85)
      : currency === 'PKR'
        ? tier.pricePkr
        : tier.priceMonthly;
  const amountMinor = Math.round(amountMajor * 100);

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountMinor,
      currency,
      receipt: orderRef,
      notes: {
        organizationId: String(org._id),
        organizationName: org.name,
        packageTier: tier.id,
      },
    }),
  });

  const rzpData = (await rzpResponse.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    error?: { description?: string };
  };

  if (!rzpResponse.ok || !rzpData.id) {
    res.status(502).json({
      error: rzpData?.error?.description || 'Unable to initialize Razorpay payment order.',
    });
    return;
  }

  await PaymentOrder.create({
    orderRef,
    organizationId: org._id,
    organizationName: org.name,
    requestedByUserId: req.authUser!.userId,
    requestedByEmail: req.authUser!.email,
    packageTier: tier.id,
    creditsToGrant: tier.isUnlimited ? 0 : tier.quota,
    grantsUnlimited: tier.isUnlimited,
    amountUsd: tier.priceMonthly,
    amountPkr: tier.pricePkr,
    gateway: 'razorpay',
    status: 'Created',
    razorpayOrderId: rzpData.id,
  });

  res.status(201).json({
    orderRef,
    razorpayOrderId: rzpData.id,
    keyId,
    amount: rzpData.amount || amountMinor,
    currency: rzpData.currency || currency,
    packageTier: tier.id,
    prefill: {
      name: req.authUser!.fullName,
      email: req.authUser!.email,
    },
  });
}

// Org Admin: Verify Razorpay HMAC-SHA256 signature & grant credits
export async function verifyRazorpayPayment(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { keySecret } = getRazorpayCredentials();
  if (!keySecret) {
    res.status(503).json({ error: 'Razorpay verification secret is not configured.' });
    return;
  }

  const rzpOrderId = sanitizePlainString(req.body?.razorpay_order_id, 120);
  const rzpPaymentId = sanitizePlainString(req.body?.razorpay_payment_id, 120);
  const rzpSignature = sanitizePlainString(req.body?.razorpay_signature, 200);

  if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
    res.status(400).json({ error: 'Missing Razorpay payment confirmation fields.' });
    return;
  }

  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${rzpOrderId}|${rzpPaymentId}`)
    .digest('hex');

  const sigBuffer = Buffer.from(rzpSignature, 'utf8');
  const expectedBuffer = Buffer.from(expectedHex, 'utf8');
  if (
    sigBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
    return;
  }

  const order = await PaymentOrder.findOneAndUpdate(
    {
      razorpayOrderId: rzpOrderId,
      organizationId: req.authUser!.organizationId,
      gateway: 'razorpay',
      status: 'Created',
    },
    {
      $set: {
        status: 'Verified',
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: rzpSignature,
        verifiedByEmail: 'Razorpay Automated Verification',
        verifiedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!order) {
    const existing = await PaymentOrder.findOne({
      razorpayOrderId: rzpOrderId,
      organizationId: req.authUser!.organizationId,
    }).lean();
    if (existing && existing.status === 'Verified') {
      const org = await Organization.findById(req.authUser!.organizationId).lean();
      res.json({ order: existing, organization: org });
      return;
    }
    res.status(404).json({ error: 'Matching Razorpay order not found.' });
    return;
  }

  const updatedOrg = await applyVerifiedPackageToOrganization({
    organizationId: order.organizationId,
    packageTier: order.packageTier,
    creditsToGrant: order.creditsToGrant,
    grantsUnlimited: order.grantsUnlimited,
  });

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: order.organizationId,
    action: 'PAYMENT_VERIFIED_RAZORPAY',
    targetType: 'PaymentOrder',
    targetId: order.orderRef,
    summary: `Verified Razorpay (India) payment (${rzpPaymentId}) for ${order.packageTier} (${order.grantsUnlimited ? 'Unlimited credits' : `+${order.creditsToGrant} credits`}).`,
  });

  if (updatedOrg) {
    await dispatchTransactionalEmail({
      recipientEmail: updatedOrg.contactEmail,
      organizationId: updatedOrg._id,
      template: 'PAYMENT_VERIFIED',
      subject: `Credits Activated: ${order.packageTier} (${order.orderRef})`,
      textBody: `Your Razorpay payment ${rzpPaymentId} has been verified. ${order.grantsUnlimited ? 'Enterprise Unlimited certificate issuance is now active.' : `${order.creditsToGrant} certificate credits have been added to ${updatedOrg.name}.`}`,
      bodySummary: `Razorpay payment verified and credits activated for ${updatedOrg.name}.`,
    });
  }

  res.json({ order, organization: updatedOrg });
}

// Org Admin: List organization's custom wallet requests (includes QR when Allowed)
export async function listOrgWalletRequests(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const docs = await WalletRequest.find({
    organizationId: req.authUser!.organizationId,
  })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  const requests = await Promise.all(docs.map((d) => serializeWalletRequest(d)));
  res.json({ requests });
}

// Org Admin: Request permission from System Admin to pay via an unlisted local wallet/bank
export async function createOrgWalletRequest(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const requestedWalletName = sanitizePlainString(req.body?.requestedWalletName, 80);
  const userMessage = sanitizePlainString(req.body?.userMessage, 400);
  const packageTier = sanitizePlainString(req.body?.packageTier, 60);

  if (!requestedWalletName || requestedWalletName.length < 2) {
    res.status(400).json({ error: 'Enter the wallet or bank name you wish to use (e.g. NayaPay, Meezan Bank).' });
    return;
  }

  const org = await Organization.findById(req.authUser!.organizationId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const openCount = await WalletRequest.countDocuments({
    organizationId: org._id,
    status: 'Pending',
  });
  if (openCount >= 5) {
    res.status(429).json({
      error: 'You already have 5 pending wallet requests awaiting admin review.',
    });
    return;
  }

  const created = await WalletRequest.create({
    organizationId: org._id,
    organizationName: org.name,
    requestedByUserId: req.authUser!.userId,
    requestedByEmail: req.authUser!.email,
    requestedWalletName,
    packageTier,
    userMessage:
      userMessage ||
      `We would like to pay via ${requestedWalletName}. Will you allow this wallet and share your receiving account details?`,
    status: 'Pending',
  });

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'WALLET_REQUEST_SUBMITTED',
    targetType: 'WalletRequest',
    targetId: String(created._id),
    summary: `Requested permission to pay using ${requestedWalletName}.`,
  });

  const settings = await getOrCreatePaymentSettings();
  const adminEmail = settings.adminContactEmail?.trim() || '';
  if (adminEmail) {
    await dispatchTransactionalEmail({
      recipientEmail: adminEmail,
      organizationId: org._id,
      template: 'ADMIN_WALLET_REQUEST',
      subject: `Custom Wallet Request: ${requestedWalletName} — ${org.name}`,
      textBody:
        `${org.name} (${req.authUser!.email}) asked to pay using an unlisted wallet:\n\n` +
        `Requested Wallet / Bank: ${requestedWalletName}\n` +
        (packageTier ? `Intended Package: ${packageTier}\n` : '') +
        `Message: ${created.userMessage}\n\n` +
        `Sign in to the Admin Console → Wallet Requests to allow this wallet and share an account number (a QR code will be generated automatically).`,
      bodySummary: `Sent custom wallet request (${requestedWalletName}) alert to admin (${adminEmail}).`,
    });
  }

  const serialized = await serializeWalletRequest(created.toObject());
  res.status(201).json({
    request: serialized,
    adminContactEmail: adminEmail,
  });
}

// Org Admin: Submit Local Transfer (from public admin account OR admin-allowed custom wallet request)
export async function submitLocalPayment(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const tier = PACKAGE_TIERS.find((p) => p.id === req.body?.packageTier && p.priceMonthly > 0);
  if (!tier) {
    res.status(400).json({ error: 'Select a valid paid credit package.' });
    return;
  }

  const localMethodId = sanitizePlainString(req.body?.localMethodId, 80);
  const walletRequestId = sanitizePlainString(req.body?.walletRequestId, 80);
  const senderName = sanitizePlainString(req.body?.senderName, 120);
  const senderAccount = sanitizePlainString(req.body?.senderAccount, 80);
  const transactionId = sanitizePlainString(req.body?.transactionId, 100);
  const receiptNotes = sanitizePlainString(req.body?.receiptNotes, 400);
  const receiptCheck = sanitizeReceiptImageDataUrl(req.body?.receiptImageDataUrl);
  if (!receiptCheck.valid) {
    res.status(400).json({
      error: 'Receipt screenshot must be a valid PNG, JPEG, or WebP image under 1.2 MB.',
    });
    return;
  }

  if (!senderName || senderName.length < 2) {
    res.status(400).json({ error: 'Enter the sender account title / name.' });
    return;
  }
  if (!senderAccount || senderAccount.length < 5) {
    res.status(400).json({ error: 'Enter the sender mobile or bank account number.' });
    return;
  }
  if (!transactionId || transactionId.length < 4) {
    res.status(400).json({ error: 'Enter a valid Transaction ID (TID / Reference Number).' });
    return;
  }

  const settings = await getOrCreatePaymentSettings();
  let chosenMethodId = '';
  let chosenWalletReqId = '';
  let chosenProvider = '';
  let chosenAccountTitle = '';
  let chosenAccountNumber = '';

  if (walletRequestId) {
    const allowedWallet = await WalletRequest.findOne({
      _id: walletRequestId,
      organizationId: req.authUser!.organizationId,
      status: 'Allowed',
    }).lean();

    if (!allowedWallet || !allowedWallet.adminAccountNumber) {
      res.status(400).json({
        error: 'This custom wallet request has not been allowed by the administrator yet.',
      });
      return;
    }
    chosenWalletReqId = String(allowedWallet._id);
    chosenProvider = allowedWallet.requestedWalletName;
    chosenAccountTitle = allowedWallet.adminAccountTitle;
    chosenAccountNumber = allowedWallet.adminAccountNumber;
  } else {
    const chosenMethod = (settings.localMethods || []).find(
      (m: { methodId: string; isActive?: boolean }) =>
        m.methodId === localMethodId && m.isActive !== false
    );
    if (!chosenMethod) {
      res.status(400).json({
        error: 'Selected local payment account is unavailable. Refresh and select an active method.',
      });
      return;
    }
    chosenMethodId = chosenMethod.methodId;
    chosenProvider = chosenMethod.provider;
    chosenAccountTitle = chosenMethod.accountTitle;
    chosenAccountNumber = chosenMethod.accountNumber;
  }

  const duplicateTid = await PaymentOrder.findOne({
    transactionId,
    status: { $in: ['Pending Verification', 'Verified'] },
  }).lean();
  if (duplicateTid) {
    res.status(409).json({
      error: `Transaction ID "${transactionId}" has already been submitted for verification.`,
    });
    return;
  }

  const org = await Organization.findById(req.authUser!.organizationId).lean();
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const orderRef = generateOrderRef();
  const order = await PaymentOrder.create({
    orderRef,
    organizationId: org._id,
    organizationName: org.name,
    requestedByUserId: req.authUser!.userId,
    requestedByEmail: req.authUser!.email,
    packageTier: tier.id,
    creditsToGrant: tier.isUnlimited ? 0 : tier.quota,
    grantsUnlimited: tier.isUnlimited,
    amountUsd: tier.priceMonthly,
    amountPkr: tier.pricePkr,
    gateway: 'local',
    status: 'Pending Verification',
    localMethodId: chosenMethodId,
    walletRequestId: chosenWalletReqId,
    localProvider: chosenProvider,
    localAccountTitle: chosenAccountTitle,
    localAccountNumber: chosenAccountNumber,
    senderName,
    senderAccount,
    transactionId,
    receiptNotes,
    receiptImageDataUrl: receiptCheck.value,
  });

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: org._id,
    action: 'LOCAL_PAYMENT_SUBMITTED',
    targetType: 'PaymentOrder',
    targetId: order.orderRef,
    summary: `Submitted ${chosenProvider} payment (${transactionId}) for ${tier.id}. Awaiting admin verification.`,
  });

  const adminEmail = settings.adminContactEmail?.trim();
  if (adminEmail) {
    await dispatchTransactionalEmail({
      recipientEmail: adminEmail,
      organizationId: org._id,
      template: 'ADMIN_PAYMENT_VERIFICATION_NEEDED',
      subject: `Payment Received (${chosenProvider}) — ${org.name} [${orderRef}]`,
      textBody:
        `A new local payment has been submitted for verification:\n\n` +
        `Order Ref: ${orderRef}\n` +
        `Organization: ${org.name}\n` +
        `Package: ${tier.id} (${tier.isUnlimited ? 'Unlimited Credits' : `+${tier.quota} Credits`})\n` +
        `Amount: PKR ${tier.pricePkr.toLocaleString()} ($${tier.priceMonthly})\n` +
        `Method: ${chosenProvider} (${chosenAccountNumber})\n` +
        `Sender: ${senderName} (${senderAccount})\n` +
        `Transaction ID (TID): ${transactionId}\n\n` +
        `Kindly sign in to the Admin Console to verify and activate these credits.`,
      bodySummary: `Sent local payment verification alert to admin (${adminEmail}) for ${orderRef}.`,
    });
  }

  res.status(201).json({
    order,
    adminContactEmail: adminEmail || '',
  });
}

// System Admin: Get full payment settings with live QR previews
export async function getAdminPaymentSettings(_req: Request, res: Response): Promise<void> {
  const settings = await getOrCreatePaymentSettings();
  const localMethods = await serializeMethodsWithQr(settings.localMethods || [], false);
  const paddle = getPaddleCredentials();

  res.json({
    adminContactEmail: settings.adminContactEmail || '',
    paddleEnabled: settings.paddleEnabled !== false,
    paddleConfigured: isPaddleConfigured(),
    paddleEnvironment: paddle.environment,
    razorpayEnabled: Boolean(settings.razorpayEnabled),
    razorpayConfigured: isRazorpayConfigured(),
    localMethods,
  });
}

// System Admin: Update payment settings & auto-generate QR codes for local accounts
export async function saveAdminPaymentSettings(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const rawEmail = sanitizePlainString(req.body?.adminContactEmail, 254);
  if (rawEmail) {
    const emailCheck = validateEmailStrict(rawEmail);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
  }

  const paddleEnabled = Boolean(req.body?.paddleEnabled ?? true);
  const razorpayEnabled = Boolean(req.body?.razorpayEnabled ?? true);
  const rawMethods = Array.isArray(req.body?.localMethods) ? req.body.localMethods : [];

  const normalizedMethods: Array<{
    methodId: string;
    provider: string;
    accountTitle: string;
    accountNumber: string;
    bankName: string;
    instructions: string;
    qrPayload: string;
    customQrDataUrl: string;
    isActive: boolean;
  }> = [];

  for (const item of rawMethods.slice(0, 15)) {
    const provider = sanitizePlainString(item?.provider, 60);
    const accountTitle = sanitizePlainString(item?.accountTitle, 100);
    const accountNumber = sanitizePlainString(item?.accountNumber, 80);
    const bankName = sanitizePlainString(item?.bankName, 100);
    const instructions = sanitizePlainString(item?.instructions, 300);
    const customQrPayload = sanitizePlainString(item?.qrPayload, 1024);
    const customQrDataUrl = sanitizeRasterQrDataUrl(item?.customQrDataUrl);
    const isActive = item?.isActive !== false;

    if (!provider || provider.length < 2) {
      res.status(400).json({ error: 'Local payment provider / wallet name is required.' });
      return;
    }
    if (!accountTitle || accountTitle.length < 2) {
      res.status(400).json({ error: `Account title is required for ${provider}.` });
      return;
    }
    if (!accountNumber || accountNumber.length < 5) {
      res.status(400).json({ error: `Valid account/mobile number is required for ${provider}.` });
      return;
    }

    const methodId =
      sanitizePlainString(item?.methodId, 60) ||
      `${provider.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${crypto.randomBytes(3).toString('hex')}`;

    const qrPayload = buildLocalPaymentQrPayload({
      provider,
      accountTitle,
      accountNumber,
      bankName,
      customQrPayload,
    });

    normalizedMethods.push({
      methodId,
      provider,
      accountTitle,
      accountNumber,
      bankName,
      instructions,
      qrPayload,
      customQrDataUrl,
      isActive,
    });
  }

  const settings = await getOrCreatePaymentSettings();
  settings.adminContactEmail = rawEmail.toLowerCase();
  settings.paddleEnabled = paddleEnabled;
  settings.razorpayEnabled = razorpayEnabled;
  settings.localMethods = normalizedMethods;
  await settings.save();

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'PAYMENT_SETTINGS_UPDATED',
    targetType: 'PaymentSettings',
    targetId: 'default',
    summary: `Updated payment configuration (${normalizedMethods.length} local channel(s), Paddle ${paddleEnabled ? 'enabled' : 'disabled'}, Razorpay India ${razorpayEnabled ? 'enabled' : 'disabled'}).`,
  });

  const localMethodsWithQr = await serializeMethodsWithQr(normalizedMethods, false);
  const paddle = getPaddleCredentials();
  res.json({
    adminContactEmail: settings.adminContactEmail,
    paddleEnabled: settings.paddleEnabled,
    paddleConfigured: isPaddleConfigured(),
    paddleEnvironment: paddle.environment,
    razorpayEnabled: settings.razorpayEnabled,
    razorpayConfigured: isRazorpayConfigured(),
    localMethods: localMethodsWithQr,
  });
}

// System Admin: List user custom wallet requests
export async function listAdminWalletRequests(req: Request, res: Response): Promise<void> {
  const statusFilter = sanitizePlainString(req.query.status, 30);
  const query: Record<string, unknown> = {};
  if (statusFilter && statusFilter !== 'All') {
    query.status = statusFilter;
  }
  const docs = await WalletRequest.find(query).sort({ createdAt: -1 }).limit(100).lean();
  const requests = await Promise.all(docs.map((d) => serializeWalletRequest(d)));
  res.json({ requests });
}

// System Admin: Allow (with account number + auto QR) or Decline a user wallet request
export async function respondToWalletRequest(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const action = sanitizePlainString(req.body?.action, 20);
  if (action !== 'allow' && action !== 'decline') {
    res.status(400).json({ error: 'Action must be either allow or decline.' });
    return;
  }

  const existing = await WalletRequest.findById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Wallet request not found.' });
    return;
  }
  if (existing.status !== 'Pending') {
    res.status(409).json({ error: `This wallet request has already been ${existing.status}.` });
    return;
  }

  if (action === 'decline') {
    const adminNote = sanitizePlainString(req.body?.adminNote, 400);
    if (!adminNote || adminNote.length < 4) {
      res.status(400).json({ error: 'Provide a clear reason when declining a wallet request.' });
      return;
    }

    const declined = await WalletRequest.findOneAndUpdate(
      { _id: existing._id, status: 'Pending' },
      {
        $set: {
          status: 'Declined',
          adminNote,
          respondedByEmail: req.authUser!.email,
          respondedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!declined) {
      res.status(409).json({ error: 'Wallet request was already processed.' });
      return;
    }

    await AuditLog.create({
      actorUserId: req.authUser!.userId,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      organizationId: declined.organizationId,
      action: 'WALLET_REQUEST_DECLINED',
      targetType: 'WalletRequest',
      targetId: String(declined._id),
      summary: `Declined ${declined.requestedWalletName} request from ${declined.organizationName}: ${adminNote}`,
    });

    await dispatchTransactionalEmail({
      recipientEmail: declined.requestedByEmail,
      organizationId: declined.organizationId,
      template: 'WALLET_REQUEST_DECLINED',
      subject: `Wallet Request Update — ${declined.requestedWalletName}`,
      textBody: `Your request to pay via ${declined.requestedWalletName} could not be approved. Note from Admin: ${adminNote}`,
      bodySummary: `Sent wallet decline notice for ${declined.requestedWalletName}.`,
    });

    res.json({ request: await serializeWalletRequest(declined.toObject()) });
    return;
  }

  const accountTitle = sanitizePlainString(req.body?.accountTitle, 100);
  const accountNumber = sanitizePlainString(req.body?.accountNumber, 80);
  const bankName = sanitizePlainString(req.body?.bankName, 100);
  const instructions = sanitizePlainString(req.body?.instructions, 300);
  const customQrPayload = sanitizePlainString(req.body?.qrPayload, 1024);
  const customQrDataUrl = sanitizeRasterQrDataUrl(req.body?.customQrDataUrl);
  const adminNote = sanitizePlainString(req.body?.adminNote, 300);
  const publishPublicly = Boolean(req.body?.publishPublicly);

  if (!accountTitle || accountTitle.length < 2) {
    res.status(400).json({ error: 'Enter the receiving Account Title.' });
    return;
  }
  if (!accountNumber || accountNumber.length < 5) {
    res.status(400).json({ error: 'Enter a valid receiving Account / Mobile / IBAN Number.' });
    return;
  }

  const qrPayload = buildLocalPaymentQrPayload({
    provider: existing.requestedWalletName,
    accountTitle,
    accountNumber,
    bankName,
    customQrPayload,
  });

  const allowed = await WalletRequest.findOneAndUpdate(
    { _id: existing._id, status: 'Pending' },
    {
      $set: {
        status: 'Allowed',
        adminAccountTitle: accountTitle,
        adminAccountNumber: accountNumber,
        adminBankName: bankName,
        adminInstructions: instructions,
        qrPayload,
        customQrDataUrl,
        publishedPublicly: publishPublicly,
        adminNote,
        respondedByEmail: req.authUser!.email,
        respondedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!allowed) {
    res.status(409).json({ error: 'Wallet request was already processed.' });
    return;
  }

  if (publishPublicly) {
    const settings = await getOrCreatePaymentSettings();
    const methodId = `${existing.requestedWalletName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}_${crypto.randomBytes(3).toString('hex')}`;
    settings.localMethods.push({
      methodId,
      provider: existing.requestedWalletName,
      accountTitle,
      accountNumber,
      bankName,
      instructions,
      qrPayload,
      customQrDataUrl,
      isActive: true,
    });
    await settings.save();
  }

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: allowed.organizationId,
    action: 'WALLET_REQUEST_ALLOWED',
    targetType: 'WalletRequest',
    targetId: String(allowed._id),
    summary: `Allowed ${allowed.requestedWalletName} for ${allowed.organizationName} (${accountNumber}) with auto-generated QR.`,
  });

  await dispatchTransactionalEmail({
    recipientEmail: allowed.requestedByEmail,
    organizationId: allowed.organizationId,
    template: 'WALLET_REQUEST_ALLOWED',
    subject: `Wallet Approved: ${allowed.requestedWalletName} QR Ready`,
    textBody:
      `Your request to pay using ${allowed.requestedWalletName} has been approved by the System Administrator.\n\n` +
      `Account Title: ${accountTitle}\n` +
      `Account Number: ${accountNumber}\n` +
      (bankName ? `Bank: ${bankName}\n` : '') +
      `Open the Credit Checkout modal under Local Wallets to scan the generated QR code and submit your Transaction ID (TID).`,
    bodySummary: `Approved custom wallet ${allowed.requestedWalletName} for ${allowed.organizationName}.`,
  });

  res.json({ request: await serializeWalletRequest(allowed.toObject()) });
}

// System Admin: List payment orders across all organizations
export async function listAdminPaymentOrders(req: Request, res: Response): Promise<void> {
  const statusFilter = sanitizePlainString(req.query.status, 40);
  const query: Record<string, unknown> = {};
  if (statusFilter && statusFilter !== 'All') {
    query.status = statusFilter;
  }
  const orders = await PaymentOrder.find(query).sort({ createdAt: -1 }).limit(150).lean();
  res.json({ orders });
}

// System Admin: Verify or Reject a local payment order and atomically grant credits
export async function verifyOrRejectLocalPayment(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const action = sanitizePlainString(req.body?.action, 20);
  const note = sanitizePlainString(req.body?.note, 400);

  if (action !== 'verify' && action !== 'reject') {
    res.status(400).json({ error: 'Action must be either verify or reject.' });
    return;
  }
  if (action === 'reject' && note.length < 4) {
    res.status(400).json({ error: 'Provide a clear reason when rejecting a payment.' });
    return;
  }

  const nextStatus = action === 'verify' ? 'Verified' : 'Rejected';
  const order = await PaymentOrder.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending Verification' },
    {
      $set: {
        status: nextStatus,
        adminNote: note,
        verifiedByEmail: req.authUser!.email,
        verifiedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!order) {
    res.status(404).json({
      error: 'Payment order not found or has already been processed.',
    });
    return;
  }

  let updatedOrg = null;
  if (action === 'verify') {
    updatedOrg = await applyVerifiedPackageToOrganization({
      organizationId: order.organizationId,
      packageTier: order.packageTier,
      creditsToGrant: order.creditsToGrant,
      grantsUnlimited: order.grantsUnlimited,
    });
  }

  await AuditLog.create({
    actorUserId: req.authUser!.userId,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    organizationId: order.organizationId,
    action: action === 'verify' ? 'PAYMENT_VERIFIED_ADMIN' : 'PAYMENT_REJECTED_ADMIN',
    targetType: 'PaymentOrder',
    targetId: order.orderRef,
    summary:
      action === 'verify'
        ? `Verified ${order.localProvider} payment ${order.transactionId} (${order.orderRef}) and activated ${order.packageTier}.`
        : `Rejected ${order.localProvider} payment ${order.transactionId} (${order.orderRef}): ${note}`,
  });

  const targetOrg = updatedOrg || (await Organization.findById(order.organizationId).lean());
  if (targetOrg) {
    await dispatchTransactionalEmail({
      recipientEmail: targetOrg.contactEmail,
      organizationId: targetOrg._id,
      template: action === 'verify' ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
      subject:
        action === 'verify'
          ? `Payment Verified & Credits Activated — ${order.packageTier}`
          : `Payment Verification Declined — ${order.orderRef}`,
      textBody:
        action === 'verify'
          ? `Your ${order.localProvider} payment (TID: ${order.transactionId}) has been verified. ${order.grantsUnlimited ? 'Enterprise Unlimited issuance is now active.' : `${order.creditsToGrant} certificate credits have been added to ${targetOrg.name}.`}`
          : `Your ${order.localProvider} payment (TID: ${order.transactionId}) could not be verified. Reason: ${note}`,
      bodySummary: `Sent payment ${action} update for ${order.orderRef} to ${targetOrg.contactEmail}.`,
    });
  }

  res.json({ order, organization: updatedOrg });
}

// Public Webhook: Paddle Server-to-Server Event (Billing notifications)
export async function handlePaddleWebhook(req: Request, res: Response): Promise<void> {
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET?.trim() || '';
  if (!webhookSecret) {
    res.status(503).json({ error: 'Paddle webhook secret is not configured.' });
    return;
  }

  const signatureHeader = req.headers['paddle-signature'];
  if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    res.status(400).json({ error: 'Missing Paddle-Signature header.' });
    return;
  }

  const parts = Object.fromEntries(
    signatureHeader.split(';').map((part) => {
      const idx = part.indexOf('=');
      return idx > 0 ? [part.slice(0, idx).trim(), part.slice(idx + 1).trim()] : ['', ''];
    })
  );
  const ts = parts.ts;
  const h1 = parts.h1;
  if (!ts || !h1) {
    res.status(400).json({ error: 'Invalid Paddle-Signature format.' });
    return;
  }

  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const rawPayload = rawBody ? rawBody.toString('utf8') : JSON.stringify(req.body || {});
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${ts}:${rawPayload}`)
    .digest('hex');

  const sigBuf = Buffer.from(h1, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid Paddle webhook signature.' });
    return;
  }

  const eventType = sanitizePlainString(req.body?.event_type, 80);
  const transactionId = sanitizePlainString(req.body?.data?.id, 120);

  if (
    (eventType === 'transaction.completed' || eventType === 'transaction.paid') &&
    transactionId
  ) {
    const order = await PaymentOrder.findOneAndUpdate(
      {
        paddleTransactionId: transactionId,
        gateway: 'paddle',
        status: 'Created',
      },
      {
        $set: {
          status: 'Verified',
          verifiedByEmail: 'Paddle Webhook',
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );

    if (order) {
      const updatedOrg = await applyVerifiedPackageToOrganization({
        organizationId: order.organizationId,
        packageTier: order.packageTier,
        creditsToGrant: order.creditsToGrant,
        grantsUnlimited: order.grantsUnlimited,
      });

      await AuditLog.create({
        actorEmail: 'paddle-webhook@certishield',
        actorRole: 'Webhook',
        organizationId: order.organizationId,
        action: 'PAYMENT_VERIFIED_PADDLE_WEBHOOK',
        targetType: 'PaymentOrder',
        targetId: order.orderRef,
        summary: `Webhook verified Paddle payment (${transactionId}) for ${order.packageTier}.`,
      });

      if (updatedOrg) {
        await dispatchTransactionalEmail({
          recipientEmail: updatedOrg.contactEmail,
          organizationId: updatedOrg._id,
          template: 'PAYMENT_VERIFIED',
          subject: `Credits Activated: ${order.packageTier} (${order.orderRef})`,
          textBody: `Your international payment via Paddle (${transactionId}) has been verified. ${order.grantsUnlimited ? 'Enterprise Unlimited certificate issuance is now active.' : `${order.creditsToGrant} certificate credits have been added to ${updatedOrg.name}.`}`,
          bodySummary: `Paddle webhook activated credits for ${updatedOrg.name}.`,
        });
      }
    }
  }

  res.json({ received: true });
}

// Public Webhook: Razorpay Server-to-Server Event
export async function handleRazorpayWebhook(req: Request, res: Response): Promise<void> {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  if (!webhookSecret) {
    res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
    return;
  }

  const signature = req.headers['x-razorpay-signature'];
  if (typeof signature !== 'string' || !signature.trim()) {
    res.status(400).json({ error: 'Missing x-razorpay-signature header.' });
    return;
  }

  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const rawPayload = rawBody ? rawBody.toString('utf8') : JSON.stringify(req.body || {});
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawPayload)
    .digest('hex');

  const sigBuf = Buffer.from(signature.trim(), 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
    return;
  }

  const eventName = sanitizePlainString(req.body?.event, 80);
  const paymentEntity = req.body?.payload?.payment?.entity;
  const orderEntity = req.body?.payload?.order?.entity;
  const rzpOrderId = sanitizePlainString(paymentEntity?.order_id || orderEntity?.id, 120);
  const rzpPaymentId = sanitizePlainString(paymentEntity?.id, 120);

  if ((eventName === 'payment.captured' || eventName === 'order.paid') && rzpOrderId) {
    const order = await PaymentOrder.findOneAndUpdate(
      {
        razorpayOrderId: rzpOrderId,
        gateway: 'razorpay',
        status: 'Created',
      },
      {
        $set: {
          status: 'Verified',
          razorpayPaymentId: rzpPaymentId,
          verifiedByEmail: 'Razorpay Webhook',
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );

    if (order) {
      const updatedOrg = await applyVerifiedPackageToOrganization({
        organizationId: order.organizationId,
        packageTier: order.packageTier,
        creditsToGrant: order.creditsToGrant,
        grantsUnlimited: order.grantsUnlimited,
      });

      await AuditLog.create({
        actorEmail: 'razorpay-webhook@certishield',
        actorRole: 'Webhook',
        organizationId: order.organizationId,
        action: 'PAYMENT_VERIFIED_RAZORPAY_WEBHOOK',
        targetType: 'PaymentOrder',
        targetId: order.orderRef,
        summary: `Webhook verified Razorpay order (${rzpOrderId}) for ${order.packageTier}.`,
      });

      if (updatedOrg) {
        await dispatchTransactionalEmail({
          recipientEmail: updatedOrg.contactEmail,
          organizationId: updatedOrg._id,
          template: 'PAYMENT_VERIFIED',
          subject: `Credits Activated: ${order.packageTier} (${order.orderRef})`,
          textBody: `Your Razorpay payment for order ${rzpOrderId} has been verified. ${order.grantsUnlimited ? 'Enterprise Unlimited certificate issuance is now active.' : `${order.creditsToGrant} certificate credits have been added to ${updatedOrg.name}.`}`,
          bodySummary: `Razorpay webhook activated credits for ${updatedOrg.name}.`,
        });
      }
    }
  }

  res.json({ received: true });
}
