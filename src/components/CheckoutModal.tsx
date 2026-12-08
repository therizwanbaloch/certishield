import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Globe,
  ImageUp,
  Mail,
  MessageSquarePlus,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest } from '../lib/api';
import type {
  Organization,
  PackageTier,
  PackageTierId,
  PaymentOrder,
  PublicPaymentMethodsResponse,
  WalletRequest,
} from '../types';

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      order_id: string;
      prefill?: { name?: string; email?: string };
      theme?: { color?: string };
      handler: (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => void | Promise<void>;
      modal?: { ondismiss?: () => void };
    }) => { open: () => void };
    Paddle?: {
      Environment?: { set: (env: 'sandbox' | 'production') => void };
      Initialize: (options: {
        token: string;
        eventCallback?: (event: {
          name?: string;
          data?: { transaction_id?: string };
        }) => void;
      }) => void;
      Checkout: {
        open: (options: { transactionId: string }) => void;
      };
    };
  }
}

interface CheckoutModalProps {
  initialTierId: PackageTierId;
  packages: PackageTier[];
  organization: Organization;
  onClose: () => void;
  onOrganizationUpdated: (org: Organization) => void;
  onOrderSubmitted?: (order: PaymentOrder) => void;
}

function loadExternalScript(src: string, readyCheck: () => boolean): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (readyCheck()) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(readyCheck()), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(readyCheck());
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function buildAdminVerificationMailto(params: {
  adminEmail: string;
  organizationName: string;
  orderRef: string;
  packageTier: string;
  amountPkr: number;
  amountUsd: number;
  provider?: string;
  transactionId?: string;
  senderName?: string;
  senderAccount?: string;
}): string {
  const subject = `Payment Verification Request: ${params.organizationName} [${params.orderRef}]`;
  const lines = [
    'Hello CertiShield Admin,',
    '',
    'We have completed our local payment and request activation of our certificate credits:',
    `Organization: ${params.organizationName}`,
    `Order Reference: ${params.orderRef}`,
    `Package Selected: ${params.packageTier}`,
    `Amount Paid: PKR ${params.amountPkr.toLocaleString()} ($${params.amountUsd})`,
  ];
  if (params.provider) lines.push(`Payment Method: ${params.provider}`);
  if (params.senderName) lines.push(`Sender Name: ${params.senderName}`);
  if (params.senderAccount) lines.push(`Sender Account: ${params.senderAccount}`);
  if (params.transactionId) lines.push(`Transaction ID (TID): ${params.transactionId}`);
  lines.push('', 'Kindly verify this payment and activate our credits. Thank you.');

  return `mailto:${encodeURIComponent(params.adminEmail)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(lines.join('\n'))}`;
}

interface SelectableLocalOption {
  key: string;
  kind: 'public' | 'custom';
  methodId?: string;
  walletRequestId?: string;
  provider: string;
  accountTitle: string;
  accountNumber: string;
  bankName: string;
  instructions: string;
  qrDataUrl: string;
}

export function CheckoutModal({
  initialTierId,
  packages,
  organization,
  onClose,
  onOrganizationUpdated,
  onOrderSubmitted,
}: CheckoutModalProps) {
  const paidPackages = packages.filter((p) => p.priceMonthly > 0);
  const defaultPaidTier =
    paidPackages.find((p) => p.id === initialTierId)?.id ||
    paidPackages[0]?.id ||
    'Growth 100';

  const [selectedTierId, setSelectedTierId] = useState<PackageTierId>(defaultPaidTier);
  const [gateway, setGateway] = useState<'paddle' | 'razorpay' | 'local'>('paddle');
  const [paymentMethods, setPaymentMethods] = useState<PublicPaymentMethodsResponse | null>(null);
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(true);
  const [selectedOptionKey, setSelectedOptionKey] = useState('');

  // Local payment submission fields
  const [senderName, setSenderName] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [receiptImageDataUrl, setReceiptImageDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');

  // Custom unlisted wallet request fields
  const [showWalletReqForm, setShowWalletReqForm] = useState(false);
  const [reqWalletName, setReqWalletName] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [submittingWalletReq, setSubmittingWalletReq] = useState(false);
  const [walletReqFeedback, setWalletReqFeedback] = useState('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [verifiedSuccessOrg, setVerifiedSuccessOrg] = useState<Organization | null>(null);
  const [submittedLocalOrder, setSubmittedLocalOrder] = useState<{
    order: PaymentOrder;
    adminContactEmail: string;
  } | null>(null);

  const loadChannels = useCallback(async () => {
    try {
      const [payRes, walletRes] = await Promise.all([
        apiRequest<PublicPaymentMethodsResponse>('/payments/methods'),
        apiRequest<{ requests: WalletRequest[] }>('/org/wallet-requests').catch(() => ({
          requests: [],
        })),
      ]);
      setPaymentMethods(payRes);
      setWalletRequests(walletRes.requests || []);

      const allowedCustom = (walletRes.requests || []).filter((r) => r.status === 'Allowed');
      if (payRes.localMethods.length > 0) {
        setSelectedOptionKey((prev) => prev || `public:${payRes.localMethods[0].methodId}`);
      } else if (allowedCustom.length > 0) {
        setSelectedOptionKey((prev) => prev || `custom:${allowedCustom[0]._id}`);
      }

      if (!payRes.paddleEnabled || !payRes.paddleConfigured) {
        if (payRes.localMethods.length > 0 || allowedCustom.length > 0) {
          setGateway('local');
        } else if (payRes.razorpayEnabled && payRes.razorpayConfigured) {
          setGateway('razorpay');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load payment channels.');
    } finally {
      setLoadingMethods(false);
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  const selectableLocalOptions: SelectableLocalOption[] = [
    ...(paymentMethods?.localMethods || []).map((m) => ({
      key: `public:${m.methodId}`,
      kind: 'public' as const,
      methodId: m.methodId,
      provider: m.provider,
      accountTitle: m.accountTitle,
      accountNumber: m.accountNumber,
      bankName: m.bankName,
      instructions: m.instructions,
      qrDataUrl: m.qrDataUrl,
    })),
    ...walletRequests
      .filter((r) => r.status === 'Allowed' && r.qrDataUrl)
      .map((r) => ({
        key: `custom:${r._id}`,
        kind: 'custom' as const,
        walletRequestId: r._id,
        provider: `${r.requestedWalletName} (Allowed for You)`,
        accountTitle: r.adminAccountTitle,
        accountNumber: r.adminAccountNumber,
        bankName: r.adminBankName,
        instructions: r.adminInstructions,
        qrDataUrl: r.qrDataUrl,
      })),
  ];

  const activeLocalOption =
    selectableLocalOptions.find((o) => o.key === selectedOptionKey) ||
    selectableLocalOptions[0] ||
    null;

  const selectedTier =
    paidPackages.find((p) => p.id === selectedTierId) || paidPackages[0] || null;

  const currentRemaining = organization.isUnlimited
    ? null
    : Math.max(0, organization.certificateQuota - organization.certificatesUsed);

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(label);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  // 1. International Checkout via Paddle Billing
  const handlePaddleCheckout = async () => {
    if (!selectedTier) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const init = await apiRequest<{
        orderRef: string;
        paddleTransactionId: string;
        clientToken: string;
        environment: 'sandbox' | 'production';
      }>('/org/payments/paddle/order', {
        method: 'POST',
        body: { packageTier: selectedTier.id },
      });

      const loaded = await loadExternalScript(
        'https://cdn.paddle.com/paddle/v2/paddle.js',
        () => Boolean(window.Paddle)
      );
      if (!loaded || !window.Paddle) {
        throw new Error(
          'Unable to load Paddle checkout script. Check your connection or use Local Transfer.'
        );
      }

      if (init.environment === 'sandbox' && window.Paddle.Environment) {
        window.Paddle.Environment.set('sandbox');
      }

      window.Paddle.Initialize({
        token: init.clientToken,
        eventCallback: (event) => {
          if (event.name === 'checkout.completed') {
            const txnId = event.data?.transaction_id || init.paddleTransactionId;
            void (async () => {
              try {
                const verified = await apiRequest<{
                  order: PaymentOrder;
                  organization: Organization | null;
                }>('/org/payments/paddle/verify', {
                  method: 'POST',
                  body: { transactionId: txnId },
                });
                if (verified.organization) {
                  onOrganizationUpdated(verified.organization);
                  setVerifiedSuccessOrg(verified.organization);
                }
                onOrderSubmitted?.(verified.order);
              } catch (verifyErr) {
                setErrorMsg(
                  verifyErr instanceof Error
                    ? verifyErr.message
                    : 'Paddle transaction verification failed.'
                );
              } finally {
                setSubmitting(false);
              }
            })();
          } else if (event.name === 'checkout.closed') {
            setSubmitting(false);
          }
        },
      });

      window.Paddle.Checkout.open({ transactionId: init.paddleTransactionId });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start Paddle international checkout.'
      );
      setSubmitting(false);
    }
  };

  // 2. India Checkout via Razorpay
  const handleRazorpayCheckout = async () => {
    if (!selectedTier) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const orderInit = await apiRequest<{
        orderRef: string;
        razorpayOrderId: string;
        keyId: string;
        amount: number;
        currency: string;
        packageTier: PackageTierId;
        prefill: { name: string; email: string };
      }>('/org/payments/razorpay/order', {
        method: 'POST',
        body: { packageTier: selectedTier.id },
      });

      const loaded = await loadExternalScript(
        'https://checkout.razorpay.com/v1/checkout.js',
        () => Boolean(window.Razorpay)
      );
      if (!loaded || !window.Razorpay) {
        throw new Error(
          'Unable to load Razorpay Checkout script. Check your internet connection or use Local Transfer.'
        );
      }

      const rzp = new window.Razorpay({
        key: orderInit.keyId,
        amount: orderInit.amount,
        currency: orderInit.currency,
        name: 'CertiShield India',
        description: `${selectedTier.name} Credit Pack (${orderInit.orderRef})`,
        order_id: orderInit.razorpayOrderId,
        prefill: orderInit.prefill,
        theme: { color: '#1d4ed8' },
        handler: async (paymentResp) => {
          try {
            const verified = await apiRequest<{
              order: PaymentOrder;
              organization: Organization | null;
            }>('/org/payments/razorpay/verify', {
              method: 'POST',
              body: paymentResp,
            });
            if (verified.organization) {
              onOrganizationUpdated(verified.organization);
              setVerifiedSuccessOrg(verified.organization);
            }
            onOrderSubmitted?.(verified.order);
          } catch (verifyErr) {
            setErrorMsg(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Razorpay payment verification failed.'
            );
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });
      rzp.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initialize Razorpay checkout.');
      setSubmitting(false);
    }
  };

  // 3. Local Transfer Submit (Public Account or Allowed Custom Wallet)
  const handleLocalPaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTier || !activeLocalOption) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: PaymentOrder; adminContactEmail: string }>(
        '/org/payments/local',
        {
          method: 'POST',
          body: {
            packageTier: selectedTier.id,
            localMethodId: activeLocalOption.kind === 'public' ? activeLocalOption.methodId : '',
            walletRequestId:
              activeLocalOption.kind === 'custom' ? activeLocalOption.walletRequestId : '',
            senderName,
            senderAccount,
            transactionId,
            receiptNotes,
            receiptImageDataUrl,
          },
        }
      );
      setSubmittedLocalOrder(res);
      onOrderSubmitted?.(res.order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit local payment details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiptFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg('Receipt screenshot must be a PNG, JPEG, or WebP image.');
      e.target.value = '';
      return;
    }

    if (file.size > 1.2 * 1024 * 1024) {
      setErrorMsg('Receipt screenshot must be 1.2 MB or smaller.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptImageDataUrl(reader.result);
        setReceiptFileName(file.name);
      }
    };
    reader.onerror = () => {
      setErrorMsg('Unable to read the selected screenshot file.');
    };
    reader.readAsDataURL(file);
  };

  // 4. Request Unlisted Wallet Permission from Admin
  const handleWalletRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setWalletReqFeedback('');
    setSubmittingWalletReq(true);
    try {
      await apiRequest<{ request: WalletRequest }>('/org/wallet-requests', {
        method: 'POST',
        body: {
          requestedWalletName: reqWalletName,
          userMessage: reqMessage,
          packageTier: selectedTier?.id || '',
        },
      });
      setReqWalletName('');
      setReqMessage('');
      setShowWalletReqForm(false);
      setWalletReqFeedback(
        'Request sent to the System Administrator. Once allowed, the wallet number & QR code will appear right here.'
      );
      await loadChannels();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send wallet permission request.');
    } finally {
      setSubmittingWalletReq(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              Certificate Credit Top-Up & Renewal
            </p>
            <h2 className="text-lg font-bold text-slate-950">
              Purchase Credits for {organization.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close checkout"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {verifiedSuccessOrg ? (
          <div className="p-8 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h3 className="text-xl font-bold text-slate-950">Payment Verified & Credits Active</h3>
            <p className="text-sm text-slate-600">
              {verifiedSuccessOrg.isUnlimited
                ? `${verifiedSuccessOrg.name} now has Unlimited certificate issuance credits active.`
                : `${verifiedSuccessOrg.name} now has ${Math.max(
                    0,
                    verifiedSuccessOrg.certificateQuota - verifiedSuccessOrg.certificatesUsed
                  ).toLocaleString()} remaining certificate credits.`}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-blue-700 px-6 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Return to Workspace
            </button>
          </div>
        ) : submittedLocalOrder ? (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <h3 className="text-base font-bold">
                  Payment Submitted for Admin Verification ({submittedLocalOrder.order.orderRef})
                </h3>
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">
                Your {submittedLocalOrder.order.localProvider} transfer (TID:{' '}
                <strong className="font-mono">{submittedLocalOrder.order.transactionId}</strong>) has
                been logged. Credits remain locked until the System Administrator verifies the
                payment (typically within a few minutes).
              </p>
            </div>

            {submittedLocalOrder.adminContactEmail ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3">
                <p className="text-xs font-semibold text-slate-900">
                  Direct Admin Verification Email
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Click below to email the System Administrator directly at{' '}
                  <strong className="text-slate-900">{submittedLocalOrder.adminContactEmail}</strong>{' '}
                  with your pre-filled Transaction ID so they can check and activate your credits
                  right away.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={buildAdminVerificationMailto({
                      adminEmail: submittedLocalOrder.adminContactEmail,
                      organizationName: organization.name,
                      orderRef: submittedLocalOrder.order.orderRef,
                      packageTier: submittedLocalOrder.order.packageTier,
                      amountPkr: submittedLocalOrder.order.amountPkr,
                      amountUsd: submittedLocalOrder.order.amountUsd,
                      provider: submittedLocalOrder.order.localProvider,
                      transactionId: submittedLocalOrder.order.transactionId,
                      senderName: submittedLocalOrder.order.senderName,
                      senderAccount: submittedLocalOrder.order.senderAccount,
                    })}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Mail className="h-4 w-4" />
                    <span>Email Admin to Verify Payment</span>
                  </a>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Step 1: Package Selection & Credit Summary */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-700">1. Select Credit Pack</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {paidPackages.map((tier) => {
                  const active = selectedTier?.id === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setSelectedTierId(tier.id)}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-blue-700 bg-blue-50/60 ring-1 ring-blue-700'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-sm font-bold text-slate-950">{tier.name}</p>
                      <p className="mt-1 text-xs font-semibold text-blue-700 tabular-nums">
                        ${tier.priceMonthly} · PKR {tier.pricePkr.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 tabular-nums">
                        {tier.isUnlimited
                          ? 'Unlimited issuance credits'
                          : `+${tier.quota.toLocaleString()} certificate credits`}
                      </p>
                    </button>
                  );
                })}
              </div>

              {selectedTier && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Credit impact:{' '}
                    {organization.isUnlimited ? (
                      <strong>Unlimited Issuance Active</strong>
                    ) : selectedTier.isUnlimited ? (
                      <strong>
                        {currentRemaining} remaining → Unlimited issuance unlocked
                      </strong>
                    ) : (
                      <strong className="tabular-nums">
                        {currentRemaining} remaining →{' '}
                        {((currentRemaining || 0) + selectedTier.quota).toLocaleString()} credits
                      </strong>
                    )}
                  </span>
                  <span className="font-bold text-slate-950 tabular-nums">
                    Payable: ${selectedTier.priceMonthly} / PKR{' '}
                    {selectedTier.pricePkr.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* Step 2: 3 Regional/Global Payment Gateways */}
            <div className="space-y-4">
              <p className="text-xs font-semibold text-slate-700">2. Choose Payment Method</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setGateway('paddle');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-semibold transition-colors ${
                    gateway === 'paddle'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Globe className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p>International (Paddle)</p>
                    <p className="font-normal text-slate-500">
                      Global Visa / Mastercard / PayPal / Apple Pay
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setGateway('razorpay');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-semibold transition-colors ${
                    gateway === 'razorpay'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CreditCard className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p>India Only (Razorpay)</p>
                    <p className="font-normal text-slate-500">
                      UPI, Indian Cards & NetBanking
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setGateway('local');
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-semibold transition-colors ${
                    gateway === 'local'
                      ? 'border-blue-700 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p>Local Wallets & QR</p>
                    <p className="font-normal text-slate-500">
                      Easypaisa, JazzCash, Bank or Custom Wallet
                    </p>
                  </div>
                </button>
              </div>

              {loadingMethods ? (
                <div className="h-40 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
              ) : gateway === 'paddle' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  {!paymentMethods?.paddleEnabled ? (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-4">
                      International checkout via Paddle is currently disabled by the administrator.
                    </div>
                  ) : !paymentMethods?.paddleConfigured ? (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
                      <p className="font-semibold">
                        Paddle International Keys Pending on Server
                      </p>
                      <p>
                        Add <code className="font-mono">PADDLE_API_KEY</code> and{' '}
                        <code className="font-mono">PADDLE_CLIENT_TOKEN</code> in your server
                        environment variables to activate Global Visa/Mastercard/PayPal checkout, or
                        use <strong>Local Wallets & QR</strong>.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-3 text-xs text-slate-600">
                        <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-700 shrink-0" />
                        <p className="leading-relaxed">
                          Pay securely from anywhere in the world via Visa, Mastercard, PayPal,
                          Apple Pay, or Google Pay. Credits activate automatically once Paddle
                          confirms payment.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting || !selectedTier}
                        onClick={() => void handlePaddleCheckout()}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                      >
                        <Globe className="h-4 w-4" />
                        <span>
                          {submitting
                            ? 'Opening International Checkout...'
                            : `Pay $${selectedTier?.priceMonthly || 0} via Paddle`}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              ) : gateway === 'razorpay' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  {!paymentMethods?.razorpayEnabled ? (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-4">
                      India checkout via Razorpay is currently disabled by the administrator. For
                      payments outside India, choose <strong>International (Paddle)</strong> or{' '}
                      <strong>Local Wallets & QR</strong>.
                    </div>
                  ) : !paymentMethods?.razorpayConfigured ? (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
                      <p className="font-semibold">Razorpay (India) API Keys Pending on Server</p>
                      <p>
                        Set <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                        <code className="font-mono">RAZORPAY_KEY_SECRET</code> for India UPI / card
                        payments, or switch to <strong>International (Paddle)</strong> /{' '}
                        <strong>Local Wallets & QR</strong>.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-3 text-xs text-slate-600">
                        <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-700 shrink-0" />
                        <p className="leading-relaxed">
                          Dedicated gateway for Indian organizations (UPI, RuPay, Visa/Mastercard
                          India, NetBanking). Signature is verified cryptographically before credits
                          are added.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting || !selectedTier}
                        onClick={() => void handleRazorpayCheckout()}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                      >
                        <CreditCard className="h-4 w-4" />
                        <span>
                          {submitting
                            ? 'Opening Razorpay India...'
                            : `Pay via Razorpay India (${selectedTier?.name})`}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
                  {walletReqFeedback && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800">
                      {walletReqFeedback}
                    </div>
                  )}

                  {/* Selectable Local Accounts (Admin Public + Allowed Custom Wallets) */}
                  {selectableLocalOptions.length > 0 ? (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {selectableLocalOptions.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setSelectedOptionKey(opt.key)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              activeLocalOption?.key === opt.key
                                ? 'border-blue-700 bg-blue-50 text-blue-900'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {opt.provider}
                            {opt.bankName ? ` · ${opt.bankName}` : ''}
                          </button>
                        ))}
                      </div>

                      {activeLocalOption && (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <div className="md:col-span-4 flex flex-col items-center justify-center rounded-xl bg-white border border-slate-200 p-3">
                            <img
                              src={activeLocalOption.qrDataUrl}
                              alt={`${activeLocalOption.provider} payment QR code`}
                              className="h-40 w-40 object-contain"
                            />
                            <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                              <QrCode className="h-3 w-3" />
                              <span>Scan QR to Pay</span>
                            </p>
                          </div>

                          <div className="md:col-span-8 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-sm text-slate-950">
                                {activeLocalOption.provider}
                                {activeLocalOption.bankName
                                  ? ` (${activeLocalOption.bankName})`
                                  : ''}
                              </span>
                              {selectedTier && (
                                <span className="font-bold text-blue-700 tabular-nums">
                                  Send PKR {selectedTier.pricePkr.toLocaleString()}
                                </span>
                              )}
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-[11px] text-slate-500">Account Title</p>
                                <p className="font-semibold text-slate-900">
                                  {activeLocalOption.accountTitle}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy('title', activeLocalOption.accountTitle)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {copiedId === 'title' ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedId === 'title' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-[11px] text-slate-500">Account / Mobile Number</p>
                                <p className="font-mono font-bold text-slate-950 tabular-nums">
                                  {activeLocalOption.accountNumber}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy('number', activeLocalOption.accountNumber)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {copiedId === 'number' ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedId === 'number' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>

                            {activeLocalOption.instructions && (
                              <p className="text-slate-600 leading-relaxed">
                                {activeLocalOption.instructions}
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* TID Submission Form */}
                      <form onSubmit={handleLocalPaymentSubmit} className="space-y-3.5">
                        <p className="text-xs font-semibold text-slate-900">
                          After transferring, submit your payment receipt details:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Sender Account Title *
                            </label>
                            <input
                              type="text"
                              required
                              value={senderName}
                              onChange={(e) => setSenderName(e.target.value)}
                              placeholder="e.g. Muhammad Bilal"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Sender Number / IBAN *
                            </label>
                            <input
                              type="text"
                              required
                              value={senderAccount}
                              onChange={(e) => setSenderAccount(e.target.value)}
                              placeholder="03XX-XXXXXXX"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Transaction ID (TID) *
                            </label>
                            <input
                              type="text"
                              required
                              value={transactionId}
                              onChange={(e) => setTransactionId(e.target.value)}
                              placeholder="TID / Reference #"
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Optional Transfer Note
                          </label>
                          <input
                            type="text"
                            value={receiptNotes}
                            onChange={(e) => setReceiptNotes(e.target.value)}
                            placeholder="Date/time of transfer or additional remarks"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                          />
                        </div>

                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-[11px] font-semibold text-slate-800">
                                Transfer Receipt Screenshot (Optional)
                              </p>
                              <p className="text-[11px] text-slate-500">
                                PNG, JPEG, or WebP up to 1.2 MB to speed up admin verification.
                              </p>
                            </div>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                              <ImageUp className="h-3.5 w-3.5 text-blue-700" />
                              <span>
                                {receiptImageDataUrl ? 'Change Screenshot' : 'Attach Screenshot'}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={handleReceiptFileChange}
                                className="sr-only"
                              />
                            </label>
                          </div>

                          {receiptImageDataUrl && (
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={receiptImageDataUrl}
                                  alt="Transfer receipt preview"
                                  className="h-12 w-12 rounded-md border border-slate-200 object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-medium text-slate-900">
                                    {receiptFileName || 'Transfer receipt'}
                                  </p>
                                  <p className="text-[11px] text-emerald-700 font-medium">
                                    Ready to attach with submission
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setReceiptImageDataUrl('');
                                  setReceiptFileName('');
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 shrink-0"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          {paymentMethods?.adminContactEmail ? (
                            <a
                              href={buildAdminVerificationMailto({
                                adminEmail: paymentMethods.adminContactEmail,
                                organizationName: organization.name,
                                orderRef: 'PRE-SUBMIT',
                                packageTier: selectedTier?.id || '',
                                amountPkr: selectedTier?.pricePkr || 0,
                                amountUsd: selectedTier?.priceMonthly || 0,
                                provider: activeLocalOption?.provider,
                                transactionId: transactionId || undefined,
                                senderName: senderName || undefined,
                                senderAccount: senderAccount || undefined,
                              })}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              <span>Email Admin: {paymentMethods.adminContactEmail}</span>
                            </a>
                          ) : (
                            <span />
                          )}

                          <button
                            type="submit"
                            disabled={submitting || !activeLocalOption}
                            className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                          >
                            {submitting ? 'Submitting...' : 'Submit Payment for Verification'}
                          </button>
                        </div>
                      </form>
                    </>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                      The System Administrator has not published any default local wallet accounts
                      yet. You can request a specific wallet below!
                    </div>
                  )}

                  {/* Custom Unlisted Wallet Permission Request Section */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Want to pay from a different wallet or bank not listed above?
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Message the System Administrator to allow your wallet. Once allowed,
                          their number & live QR code will appear right here.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowWalletReqForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5 text-blue-700" />
                        <span>{showWalletReqForm ? 'Hide Form' : 'Request Another Wallet'}</span>
                      </button>
                    </div>

                    {showWalletReqForm && (
                      <form
                        onSubmit={handleWalletRequestSubmit}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Wallet or Bank Name *
                            </label>
                            <input
                              type="text"
                              required
                              value={reqWalletName}
                              onChange={(e) => setReqWalletName(e.target.value)}
                              placeholder="e.g. NayaPay, UPaisa, Meezan Bank"
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Message to Administrator
                            </label>
                            <input
                              type="text"
                              value={reqMessage}
                              onChange={(e) => setReqMessage(e.target.value)}
                              placeholder="We want to pay via this wallet. Will you allow it?"
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={submittingWalletReq}
                            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                          >
                            {submittingWalletReq
                              ? 'Sending Request...'
                              : 'Send Wallet Request to Admin'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Pending / Declined Wallet Requests Status */}
                    {walletRequests.filter((r) => r.status !== 'Allowed').length > 0 && (
                      <div className="space-y-1.5">
                        {walletRequests
                          .filter((r) => r.status !== 'Allowed')
                          .slice(0, 3)
                          .map((reqItem) => (
                            <div
                              key={reqItem._id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]"
                            >
                              <span>
                                Requested <strong>{reqItem.requestedWalletName}</strong>
                                {reqItem.adminNote ? ` (${reqItem.adminNote})` : ''}
                              </span>
                              <span
                                className={`font-semibold ${
                                  reqItem.status === 'Pending' ? 'text-amber-700' : 'text-red-700'
                                }`}
                              >
                                {reqItem.status === 'Pending'
                                  ? 'Awaiting Admin Approval'
                                  : 'Declined'}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
