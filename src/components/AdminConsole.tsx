import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileSearch,
  Flag,
  ImageUp,
  LockKeyhole,
  Mail,
  MessageSquare,
  Plus,
  QrCode,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiRequest, formatDateTimeShort } from '../lib/api';
import { decodeQrFromImageFile } from '../lib/qrDecode';
import type {
  AdminPaymentSettingsResponse,
  AuditLogEntry,
  AuthUser,
  DisputeReport,
  LocalPaymentMethod,
  NotificationLogEntry,
  Organization,
  PaymentOrder,
  WalletRequest,
} from '../types';

type AdminTab =
  | 'organizations'
  | 'payments'
  | 'wallet-requests'
  | 'payment-settings'
  | 'audit'
  | 'disputes'
  | 'notifications'
  | 'security';

interface AdminConsoleProps {
  user: AuthUser;
}

const PRESET_LOCAL_PROVIDERS = [
  'Easypaisa',
  'JazzCash',
  'Bank Transfer',
  'SadaPay',
  'NayaPay',
  'UPaisa',
];

export function AdminConsole({ user }: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('organizations');
  const [stats, setStats] = useState({
    totalOrganizations: 0,
    pendingOrgs: 0,
    approvedOrgs: 0,
    suspendedOrgs: 0,
    totalCertificates: 0,
    revokedCertificates: 0,
    totalVerifications: 0,
    openDisputes: 0,
  });
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);
  const [pendingWalletCount, setPendingWalletCount] = useState(0);

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [orgStatusFilter, setOrgStatusFilter] = useState('All');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditAction, setAuditAction] = useState('All');
  const [disputes, setDisputes] = useState<DisputeReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);

  // Org Rejection / Suspension / Single-Delete modals
  const [statusModalOrg, setStatusModalOrg] = useState<{
    org: Organization;
    targetStatus: 'Rejected' | 'Suspended';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusErr, setStatusErr] = useState('');
  const [deleteModalOrg, setDeleteModalOrg] = useState<Organization | null>(null);
  const [deletingOrg, setDeletingOrg] = useState(false);
  const [deleteOrgErr, setDeleteOrgErr] = useState('');

  // Payments Queue state
  const [paymentOrders, setPaymentOrders] = useState<PaymentOrder[]>([]);
  const [paymentFilter, setPaymentFilter] = useState('Pending Verification');
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);
  const [rejectModalOrder, setRejectModalOrder] = useState<PaymentOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [paymentErr, setPaymentErr] = useState('');
  const [receiptPreviewOrder, setReceiptPreviewOrder] = useState<PaymentOrder | null>(null);

  // Custom Wallet Requests state
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [walletFilter, setWalletFilter] = useState('Pending');
  const [allowModalReq, setAllowModalReq] = useState<WalletRequest | null>(null);
  const [allowForm, setAllowForm] = useState({
    accountTitle: '',
    accountNumber: '',
    bankName: '',
    instructions: '',
    adminNote: '',
    publishPublicly: false,
    customQrPayload: '',
    customQrDataUrl: '',
    qrDecodeNote: '',
  });
  const [declineModalReq, setDeclineModalReq] = useState<WalletRequest | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [walletActionErr, setWalletActionErr] = useState('');
  const [processingWalletId, setProcessingWalletId] = useState<string | null>(null);

  // Payment Settings state (Admin email, Paddle Intl, Razorpay India, local QR accounts)
  const [adminContactEmail, setAdminContactEmail] = useState('');
  const [paddleEnabled, setPaddleEnabled] = useState(true);
  const [paddleConfigured, setPaddleConfigured] = useState(false);
  const [paddleEnvironment, setPaddleEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [razorpayEnabled, setRazorpayEnabled] = useState(true);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [localMethods, setLocalMethods] = useState<LocalPaymentMethod[]>([]);
  const [localQrFeedback, setLocalQrFeedback] = useState<Record<number, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsErr, setSettingsErr] = useState('');
  const [settingsMsg, setSettingsMsg] = useState('');

  // Full System Reset Security Verification state
  const [reversedPassword, setReversedPassword] = useState('');
  const [showReversedPassword, setShowReversedPassword] = useState(false);
  const [resetOtpCode, setResetOtpCode] = useState('');
  const [sendingResetOtp, setSendingResetOtp] = useState(false);
  const [resetOtpMsg, setResetOtpMsg] = useState('');
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [resettingSystem, setResettingSystem] = useState(false);
  const [resetErr, setResetErr] = useState('');
  const [resetResult, setResetResult] = useState<{
    message: string;
    deletedCounts: Record<string, number>;
  } | null>(null);

  const loadAdminOverview = useCallback(async () => {
    const [overviewRes, pendingPayRes, pendingWalletRes] = await Promise.all([
      apiRequest<{ stats: typeof stats }>('/admin/overview'),
      apiRequest<{ orders: PaymentOrder[] }>('/admin/payments?status=Pending%20Verification').catch(
        () => ({ orders: [] })
      ),
      apiRequest<{ requests: WalletRequest[] }>('/admin/wallet-requests?status=Pending').catch(
        () => ({ requests: [] })
      ),
    ]);
    setStats(overviewRes.stats);
    setPendingPaymentsCount(pendingPayRes.orders.length);
    setPendingWalletCount(pendingWalletRes.requests.length);
  }, []);

  const loadOrganizations = useCallback(async () => {
    const params = orgStatusFilter !== 'All' ? `?status=${encodeURIComponent(orgStatusFilter)}` : '';
    const res = await apiRequest<{ organizations: Organization[] }>(
      `/admin/organizations${params}`
    );
    setOrgs(res.organizations);
  }, [orgStatusFilter]);

  const loadPaymentOrders = useCallback(async () => {
    const params =
      paymentFilter !== 'All' ? `?status=${encodeURIComponent(paymentFilter)}` : '';
    const res = await apiRequest<{ orders: PaymentOrder[] }>(`/admin/payments${params}`);
    setPaymentOrders(res.orders);
  }, [paymentFilter]);

  const loadWalletRequests = useCallback(async () => {
    const params = walletFilter !== 'All' ? `?status=${encodeURIComponent(walletFilter)}` : '';
    const res = await apiRequest<{ requests: WalletRequest[] }>(
      `/admin/wallet-requests${params}`
    );
    setWalletRequests(res.requests);
  }, [walletFilter]);

  const loadPaymentSettings = useCallback(async () => {
    const res = await apiRequest<AdminPaymentSettingsResponse>('/admin/payment-settings');
    setAdminContactEmail(res.adminContactEmail || '');
    setPaddleEnabled(res.paddleEnabled);
    setPaddleConfigured(res.paddleConfigured);
    setPaddleEnvironment(res.paddleEnvironment);
    setRazorpayEnabled(res.razorpayEnabled);
    setRazorpayConfigured(res.razorpayConfigured);
    setLocalMethods(res.localMethods || []);
  }, []);

  const loadAuditLogs = useCallback(async () => {
    const params = new URLSearchParams();
    if (auditAction !== 'All') params.set('action', auditAction);
    if (auditQuery.trim()) params.set('q', auditQuery.trim());
    const res = await apiRequest<{ auditLogs: AuditLogEntry[] }>(
      `/admin/audit-logs?${params.toString()}`
    );
    setAuditLogs(res.auditLogs);
  }, [auditAction, auditQuery]);

  useEffect(() => {
    void loadAdminOverview();
  }, [loadAdminOverview]);

  useEffect(() => {
    if (tab === 'organizations') void loadOrganizations();
    else if (tab === 'payments') void loadPaymentOrders();
    else if (tab === 'wallet-requests') void loadWalletRequests();
    else if (tab === 'payment-settings') void loadPaymentSettings();
    else if (tab === 'audit') void loadAuditLogs();
    else if (tab === 'disputes') {
      apiRequest<{ disputes: DisputeReport[] }>('/admin/disputes')
        .then((r) => setDisputes(r.disputes))
        .catch(() => {});
    } else if (tab === 'notifications') {
      apiRequest<{ notifications: NotificationLogEntry[] }>('/admin/notifications')
        .then((r) => setNotifications(r.notifications))
        .catch(() => {});
    }
  }, [
    tab,
    loadOrganizations,
    loadPaymentOrders,
    loadWalletRequests,
    loadPaymentSettings,
    loadAuditLogs,
  ]);

  const handleQuickOrgStatus = async (orgId: string, status: 'Approved' | 'Pending') => {
    await apiRequest(`/admin/organizations/${orgId}/status`, {
      method: 'PATCH',
      body: { status },
    });
    await Promise.all([loadAdminOverview(), loadOrganizations()]);
  };

  const handleReasonOrgStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!statusModalOrg) return;
    setStatusErr('');
    try {
      await apiRequest(`/admin/organizations/${statusModalOrg.org._id}/status`, {
        method: 'PATCH',
        body: { status: statusModalOrg.targetStatus, reason: statusReason },
      });
      setStatusModalOrg(null);
      setStatusReason('');
      await Promise.all([loadAdminOverview(), loadOrganizations()]);
    } catch (err) {
      setStatusErr(err instanceof Error ? err.message : 'Unable to update organization status.');
    }
  };

  const handleDeleteOrganization = async () => {
    if (!deleteModalOrg) return;
    setDeleteOrgErr('');
    setDeletingOrg(true);
    try {
      await apiRequest(`/admin/organizations/${deleteModalOrg._id}`, {
        method: 'DELETE',
      });
      setDeleteModalOrg(null);
      await Promise.all([loadAdminOverview(), loadOrganizations()]);
    } catch (err) {
      setDeleteOrgErr(err instanceof Error ? err.message : 'Unable to delete organization.');
    } finally {
      setDeletingOrg(false);
    }
  };

  const handleVerifyPayment = async (orderId: string) => {
    setPaymentErr('');
    setProcessingPaymentId(orderId);
    try {
      await apiRequest(`/admin/payments/${orderId}/verify`, {
        method: 'PATCH',
        body: { action: 'verify' },
      });
      await Promise.all([loadAdminOverview(), loadPaymentOrders(), loadOrganizations()]);
    } catch (err) {
      setPaymentErr(err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleRejectPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectModalOrder) return;
    setPaymentErr('');
    setProcessingPaymentId(rejectModalOrder._id);
    try {
      await apiRequest(`/admin/payments/${rejectModalOrder._id}/verify`, {
        method: 'PATCH',
        body: { action: 'reject', note: rejectReason },
      });
      setRejectModalOrder(null);
      setRejectReason('');
      await Promise.all([loadAdminOverview(), loadPaymentOrders()]);
    } catch (err) {
      setPaymentErr(err instanceof Error ? err.message : 'Unable to reject payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleAllowWalletSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!allowModalReq) return;
    setWalletActionErr('');
    setProcessingWalletId(allowModalReq._id);
    try {
      await apiRequest(`/admin/wallet-requests/${allowModalReq._id}/respond`, {
        method: 'PATCH',
        body: {
          action: 'allow',
          accountTitle: allowForm.accountTitle,
          accountNumber: allowForm.accountNumber,
          bankName: allowForm.bankName,
          instructions: allowForm.instructions,
          adminNote: allowForm.adminNote,
          publishPublicly: allowForm.publishPublicly,
          customQrPayload: allowForm.customQrPayload,
          customQrDataUrl: allowForm.customQrDataUrl,
        },
      });
      setAllowModalReq(null);
      setAllowForm({
        accountTitle: '',
        accountNumber: '',
        bankName: '',
        instructions: '',
        adminNote: '',
        publishPublicly: false,
        customQrPayload: '',
        customQrDataUrl: '',
        qrDecodeNote: '',
      });
      await Promise.all([loadAdminOverview(), loadWalletRequests(), loadPaymentSettings()]);
    } catch (err) {
      setWalletActionErr(
        err instanceof Error ? err.message : 'Unable to allow wallet request.'
      );
    } finally {
      setProcessingWalletId(null);
    }
  };

  const handleDeclineWalletSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!declineModalReq) return;
    setWalletActionErr('');
    setProcessingWalletId(declineModalReq._id);
    try {
      await apiRequest(`/admin/wallet-requests/${declineModalReq._id}/respond`, {
        method: 'PATCH',
        body: {
          action: 'decline',
          adminNote: declineReason,
        },
      });
      setDeclineModalReq(null);
      setDeclineReason('');
      await loadWalletRequests();
    } catch (err) {
      setWalletActionErr(
        err instanceof Error ? err.message : 'Unable to decline wallet request.'
      );
    } finally {
      setProcessingWalletId(null);
    }
  };

  const handleAddLocalMethod = () => {
    setLocalMethods((prev) => [
      ...prev,
      {
        methodId: '',
        provider: 'Easypaisa',
        accountTitle: '',
        accountNumber: '',
        bankName: '',
        instructions: '',
        isActive: true,
        qrPayload: '',
        qrDataUrl: '',
      },
    ]);
  };

  const handleUpdateLocalMethod = (
    index: number,
    patch: Partial<LocalPaymentMethod>
  ) => {
    setLocalMethods((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              ...patch,
              qrDataUrl:
                patch.qrDataUrl !== undefined
                  ? patch.qrDataUrl
                  : patch.provider !== undefined ||
                      patch.accountTitle !== undefined ||
                      patch.accountNumber !== undefined ||
                      patch.bankName !== undefined
                    ? ''
                    : item.qrDataUrl,
            }
          : item
      )
    );
  };

  const handleUploadLocalQrImage = async (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSettingsErr('');
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (decoded.qrPayload) {
        handleUpdateLocalMethod(index, {
          qrPayload: decoded.qrPayload,
          customQrDataUrl: decoded.compactPngDataUrl,
          qrDataUrl: decoded.compactPngDataUrl,
        });
        setLocalQrFeedback((prev) => ({
          ...prev,
          [index]: 'Official wallet QR decoded. Click Save Payment Settings to publish.',
        }));
      } else {
        handleUpdateLocalMethod(index, {
          customQrDataUrl: decoded.compactPngDataUrl,
          qrDataUrl: decoded.compactPngDataUrl,
        });
        setLocalQrFeedback((prev) => ({
          ...prev,
          [index]: 'QR image uploaded as display QR. For best compatibility, crop tightly to the QR square.',
        }));
      }
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Could not read QR image.');
    }
  };

  const handleUploadAllowWalletQrImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWalletActionErr('');
    try {
      const decoded = await decodeQrFromImageFile(file);
      setAllowForm((prev) => ({
        ...prev,
        customQrPayload: decoded.qrPayload || prev.customQrPayload,
        customQrDataUrl: decoded.compactPngDataUrl || prev.customQrDataUrl,
        qrDecodeNote: decoded.qrPayload
          ? 'Official wallet QR decoded and ready.'
          : 'Uploaded QR screenshot attached.',
      }));
    } catch (err) {
      setWalletActionErr(err instanceof Error ? err.message : 'Could not read uploaded QR.');
    }
  };

  const handleRemoveLocalMethod = (index: number) => {
    setLocalMethods((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSavePaymentSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSettingsErr('');
    setSettingsMsg('');
    setSavingSettings(true);
    try {
      const res = await apiRequest<AdminPaymentSettingsResponse>('/admin/payment-settings', {
        method: 'PUT',
        body: {
          adminContactEmail,
          paddleEnabled,
          razorpayEnabled,
          localMethods: localMethods.map((m) => ({
            methodId: m.methodId,
            provider: m.provider,
            accountTitle: m.accountTitle,
            accountNumber: m.accountNumber,
            bankName: m.bankName,
            instructions: m.instructions,
            isActive: m.isActive,
            qrPayload: m.qrPayload || '',
            customQrDataUrl: m.customQrDataUrl || '',
          })),
        },
      });
      setAdminContactEmail(res.adminContactEmail);
      setPaddleEnabled(res.paddleEnabled);
      setPaddleConfigured(res.paddleConfigured);
      setPaddleEnvironment(res.paddleEnvironment);
      setRazorpayEnabled(res.razorpayEnabled);
      setRazorpayConfigured(res.razorpayConfigured);
      setLocalMethods(res.localMethods);
      setLocalQrFeedback({});
      setSettingsMsg(
        'Payment configuration saved and live QR codes updated for all local accounts.'
      );
    } catch (err) {
      setSettingsErr(
        err instanceof Error ? err.message : 'Unable to save payment configuration.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateDispute = async (id: string, status: DisputeReport['status']) => {
    await apiRequest(`/admin/disputes/${id}`, {
      method: 'PATCH',
      body: { status, resolutionNote: `Reviewed by ${user.email}` },
    });
    const res = await apiRequest<{ disputes: DisputeReport[] }>('/admin/disputes');
    setDisputes(res.disputes);
    await loadAdminOverview();
  };

  const handleOpenSecurityResetTab = () => {
    setResetErr('');
    setResetResult(null);
    setResetOtpMsg('');
    setResetOtpCode('');
    setReversedPassword('');
    setTab('security');
  };

  const handleDownloadSystemBackup = async () => {
    setResetErr('');
    setDownloadingBackup(true);
    try {
      const backupPayload = await apiRequest<Record<string, unknown>>('/admin/system-backup');
      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `certishield-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Unable to export JSON platform backup.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleRequestResetOtp = async () => {
    setResetErr('');
    setResetOtpMsg('');
    setSendingResetOtp(true);
    try {
      const res = await apiRequest<{ message: string; deliveryMode: string }>(
        '/admin/system-reset/request-otp',
        { method: 'POST' }
      );
      setResetOtpMsg(
        res.deliveryMode === 'Sent'
          ? res.message
          : `${res.message} (SMTP is not configured; view the 6-digit code in the Email Log tab.)`
      );
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Unable to send security verification code.');
    } finally {
      setSendingResetOtp(false);
    }
  };

  const handleSystemReset = async (e: FormEvent) => {
    e.preventDefault();
    setResetErr('');
    setResetResult(null);
    setResettingSystem(true);
    try {
      const res = await apiRequest<{
        message: string;
        deletedCounts: Record<string, number>;
      }>('/admin/system-reset', {
        method: 'POST',
        body: {
          otpCode: resetOtpCode.trim(),
          securityPassword: reversedPassword,
        },
      });
      setReversedPassword('');
      setResetOtpCode('');
      setResetOtpMsg('');
      setResetResult(res);
      setDisputes([]);
      setNotifications([]);
      await Promise.all([
        loadAdminOverview(),
        loadOrganizations(),
        loadPaymentOrders(),
        loadWalletRequests(),
        loadAuditLogs(),
      ]);
    } catch (err) {
      setResetErr(
        err instanceof Error ? err.message : 'Unable to verify administrator credentials.'
      );
    } finally {
      setResettingSystem(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold tracking-wide text-blue-700">
            System Administrator Governance Console
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">
            Registry Governance, Payments & Compliance Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-600">Signed in as {user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {stats.pendingOrgs > 0 && (
            <button
              type="button"
              onClick={() => {
                setOrgStatusFilter('Pending');
                setTab('organizations');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              <AlertCircle className="h-3.5 w-3.5 text-amber-700" />
              <span>{stats.pendingOrgs} Org Approval(s)</span>
            </button>
          )}
          {pendingPaymentsCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setPaymentFilter('Pending Verification');
                setTab('payments');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5 text-blue-700" />
              <span>{pendingPaymentsCount} Payment(s) to Verify</span>
            </button>
          )}
          {pendingWalletCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setWalletFilter('Pending');
                setTab('wallet-requests');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5 text-blue-700" />
              <span>{pendingWalletCount} Wallet Request(s)</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenSecurityResetTab}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-700" />
            <span>Delete All Data</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pending Orgs</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{stats.pendingOrgs}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Approved Orgs</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.approvedOrgs}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pending Payments</p>
          <p className="mt-1 text-2xl font-bold text-blue-700 tabular-nums">
            {pendingPaymentsCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Certificates</p>
          <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
            {stats.totalCertificates}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Verifications</p>
          <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
            {stats.totalVerifications}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Open Disputes</p>
          <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">{stats.openDisputes}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
        {(
          [
            ['organizations', 'Organizations', Building2, stats.pendingOrgs],
            ['payments', 'Payments Queue', CreditCard, pendingPaymentsCount],
            ['wallet-requests', 'Wallet Requests', MessageSquare, pendingWalletCount],
            ['payment-settings', 'Payment Settings', Settings, 0],
            ['audit', 'Audit Logs', FileSearch, 0],
            ['disputes', 'Disputes', Flag, stats.openDisputes],
            ['notifications', 'Email Log', Mail, 0],
            ['security', 'Security Reset', LockKeyhole, 0],
          ] as const
        ).map(([id, label, Icon, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === id
                ? id === 'security'
                  ? 'bg-red-700 text-white shadow-sm'
                  : 'bg-white text-slate-950 shadow-sm'
                : id === 'security'
                  ? 'text-red-700 hover:bg-red-50'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
            {count > 0 && (
              <span className="font-mono text-[11px] font-bold text-blue-700 tabular-nums">
                ({count})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ORGANIZATIONS QUEUE */}
      {tab === 'organizations' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-950">Issuing Organizations</h2>
            <select
              value={orgStatusFilter}
              onChange={(e) => setOrgStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Suspended">Suspended</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">Organization</th>
                  <th className="px-5 py-3">Credits & Tier</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Governance Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map((o) => (
                  <tr key={o._id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{o.name}</p>
                      <p className="text-slate-500">
                        {o.domain} · {o.contactEmail}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 tabular-nums">
                      <p className="font-medium text-slate-900">{o.packageTier}</p>
                      <p className="text-slate-500">
                        {o.isUnlimited
                          ? `${o.certificatesUsed} issued · Unlimited`
                          : `${o.certificatesUsed} / ${o.certificateQuota} used`}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          o.status === 'Approved'
                            ? 'text-emerald-700'
                            : o.status === 'Pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {o.status === 'Approved' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        <span>{o.status}</span>
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {o.status !== 'Approved' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickOrgStatus(o._id, 'Approved')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                          >
                            Approve
                          </button>
                        )}
                        {o.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusModalOrg({ org: o, targetStatus: 'Rejected' });
                              setStatusReason('');
                              setStatusErr('');
                            }}
                            className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                          >
                            Reject
                          </button>
                        )}
                        {o.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusModalOrg({ org: o, targetStatus: 'Suspended' });
                              setStatusReason('');
                              setStatusErr('');
                            }}
                            className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteModalOrg(o);
                            setDeleteOrgErr('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                          title={`Delete ${o.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAYMENTS VERIFICATION QUEUE */}
      {tab === 'payments' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Local & Online Credit Payment Orders
              </h2>
              <p className="text-xs text-slate-500">
                Verify local wallet & bank transfer receipts to credit organizations.
              </p>
            </div>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="Pending Verification">Pending Verification</option>
              <option value="Verified">Verified</option>
              <option value="Rejected">Rejected</option>
              <option value="All">All Orders</option>
            </select>
          </div>

          {paymentErr && (
            <div className="mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              {paymentErr}
            </div>
          )}

          {paymentOrders.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">
              No payment orders matching filter &quot;{paymentFilter}&quot;.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {paymentOrders.map((order) => (
                <div
                  key={order._id}
                  className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono font-bold text-slate-950">{order.orderRef}</span>
                      <span
                        className={`font-semibold ${
                          order.status === 'Verified'
                            ? 'text-emerald-700'
                            : order.status === 'Pending Verification'
                              ? 'text-amber-700'
                              : order.status === 'Rejected'
                                ? 'text-red-700'
                                : 'text-slate-600'
                        }`}
                      >
                        {order.status}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-slate-900">{order.organizationName}</span>
                    </div>

                    <p className="text-slate-700 tabular-nums">
                      <strong>{order.packageTier}</strong> (
                      {order.grantsUnlimited
                        ? 'Unlimited Credits'
                        : `+${order.creditsToGrant.toLocaleString()} Credits`}
                      ) · PKR {order.amountPkr.toLocaleString()} (${order.amountUsd})
                    </p>

                    {order.gateway === 'local' ? (
                      <p className="text-slate-600">
                        {order.localProvider} ({order.localAccountNumber}) · Sender:{' '}
                        <strong>{order.senderName}</strong> ({order.senderAccount}) · TID:{' '}
                        <strong className="font-mono text-slate-950">{order.transactionId}</strong>
                      </p>
                    ) : order.gateway === 'paddle' ? (
                      <p className="text-slate-600">
                        Paddle International · Transaction:{' '}
                        <span className="font-mono">{order.paddleTransactionId}</span>
                      </p>
                    ) : (
                      <p className="text-slate-600">
                        Razorpay India · Order:{' '}
                        <span className="font-mono">{order.razorpayOrderId}</span>
                        {order.razorpayPaymentId && (
                          <>
                            {' '}
                            · Payment: <span className="font-mono">{order.razorpayPaymentId}</span>
                          </>
                        )}
                      </p>
                    )}

                    {order.receiptNotes && (
                      <p className="text-slate-500">Note: {order.receiptNotes}</p>
                    )}
                    {order.receiptImageDataUrl && (
                      <div className="pt-1 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setReceiptPreviewOrder(order)}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          <img
                            src={order.receiptImageDataUrl}
                            alt={`Receipt for ${order.orderRef}`}
                            className="h-6 w-6 rounded object-cover border border-slate-200"
                          />
                          <span>View Transfer Receipt</span>
                        </button>
                      </div>
                    )}
                    {order.adminNote && (
                      <p className="text-red-700 font-medium">Admin Note: {order.adminNote}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono text-slate-400 tabular-nums mr-2">
                      {formatDateTimeShort(order.createdAt)}
                    </span>
                    {order.status === 'Pending Verification' && (
                      <>
                        <button
                          type="button"
                          disabled={processingPaymentId === order._id}
                          onClick={() => void handleVerifyPayment(order._id)}
                          className="rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          {processingPaymentId === order._id
                            ? 'Activating...'
                            : 'Verify & Activate Credits'}
                        </button>
                        <button
                          type="button"
                          disabled={processingPaymentId === order._id}
                          onClick={() => {
                            setRejectModalOrder(order);
                            setRejectReason('');
                            setPaymentErr('');
                          }}
                          className="rounded-lg border border-red-200 px-3.5 py-2 font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CUSTOM WALLET PERMISSION REQUESTS */}
      {tab === 'wallet-requests' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                User Custom Wallet & Bank Requests
              </h2>
              <p className="text-xs text-slate-500">
                When an organization asks to pay via an unlisted wallet, allow it and enter your
                receiving number or upload your wallet QR code.
              </p>
            </div>
            <select
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="Pending">Pending Requests</option>
              <option value="Allowed">Allowed</option>
              <option value="Declined">Declined</option>
              <option value="All">All Requests</option>
            </select>
          </div>

          {walletRequests.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">
              No custom wallet requests matching filter &quot;{walletFilter}&quot;.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {walletRequests.map((reqItem) => (
                <div
                  key={reqItem._id}
                  className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-950">
                        {reqItem.requestedWalletName}
                      </span>
                      <span
                        className={`font-semibold ${
                          reqItem.status === 'Allowed'
                            ? 'text-emerald-700'
                            : reqItem.status === 'Pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {reqItem.status}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-slate-800">
                        {reqItem.organizationName}
                      </span>
                      {reqItem.packageTier && (
                        <span className="text-slate-500">({reqItem.packageTier})</span>
                      )}
                    </div>

                    <p className="text-slate-600">
                      From: <strong>{reqItem.requestedByEmail}</strong> · {reqItem.userMessage}
                    </p>

                    {reqItem.status === 'Allowed' && (
                      <p className="font-mono text-slate-800">
                        Shared Account: {reqItem.adminAccountTitle} · {reqItem.adminAccountNumber}
                        {reqItem.adminBankName ? ` (${reqItem.adminBankName})` : ''}
                        {reqItem.publishedPublicly ? ' · Also Published Publicly' : ''}
                      </p>
                    )}

                    {reqItem.adminNote && (
                      <p className="text-slate-500">Admin Note: {reqItem.adminNote}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {reqItem.status === 'Allowed' && reqItem.qrDataUrl && (
                      <img
                        src={reqItem.qrDataUrl}
                        alt={`${reqItem.requestedWalletName} QR`}
                        className="h-16 w-16 rounded-lg border border-slate-200 p-1 object-contain bg-white"
                      />
                    )}
                    <span className="font-mono text-slate-400 tabular-nums">
                      {formatDateTimeShort(reqItem.createdAt)}
                    </span>
                    {reqItem.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAllowModalReq(reqItem);
                            setAllowForm({
                              accountTitle: '',
                              accountNumber: '',
                              bankName: '',
                              instructions: '',
                              adminNote: '',
                              publishPublicly: false,
                              customQrPayload: '',
                              customQrDataUrl: '',
                              qrDecodeNote: '',
                            });
                            setWalletActionErr('');
                          }}
                          className="rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          Allow & Set Number (QR)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeclineModalReq(reqItem);
                            setDeclineReason('');
                            setWalletActionErr('');
                          }}
                          className="rounded-lg border border-red-200 px-3.5 py-2 font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PAYMENT SETTINGS & AUTO QR GENERATOR */}
      {tab === 'payment-settings' && (
        <form onSubmit={handleSavePaymentSettings} className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                International, India & Verification Email Settings
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Paddle handles international global cards & PayPal (with Pakistan payouts), Razorpay
                is scoped strictly for India, and local wallets auto-generate live scannable QR
                codes.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Payment Verification Email
              </label>
              <input
                type="email"
                value={adminContactEmail}
                onChange={(e) => setAdminContactEmail(e.target.value)}
                placeholder="billing@certishield.org"
                className="w-full max-w-md rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-900"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Shown publicly on checkout and receives wallet requests & local payment alerts.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paddleEnabled}
                    onChange={(e) => setPaddleEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>Enable International Checkout (Paddle)</span>
                </label>
                <p className="text-[11px] text-slate-600">
                  Server Credentials ({paddleEnvironment}):{' '}
                  <strong className={paddleConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {paddleConfigured
                      ? 'PADDLE_API_KEY & CLIENT_TOKEN Configured'
                      : 'Add PADDLE_API_KEY & PADDLE_CLIENT_TOKEN in server env'}
                  </strong>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={razorpayEnabled}
                    onChange={(e) => setRazorpayEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>Enable India Checkout Only (Razorpay)</span>
                </label>
                <p className="text-[11px] text-slate-600">
                  Server Credentials:{' '}
                  <strong className={razorpayConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {razorpayConfigured
                      ? 'RAZORPAY_KEY_ID & SECRET Configured'
                      : 'Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in server env'}
                  </strong>
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  Local Wallets & Bank Accounts (Raast SBP QR & Native QR Upload)
                </h2>
                <p className="text-xs text-slate-600">
                  Enter your IBAN or account number for SBP Raast QR generation, OR upload an
                  official QR screenshot directly from your JazzCash, Easypaisa, or Bank app so any
                  wallet scans it cleanly.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddLocalMethod}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Local Account</span>
              </button>
            </div>

            {localMethods.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                No local payment accounts added yet. Click &quot;Add Local Account&quot; to add an
                Easypaisa, JazzCash, or Bank account.
              </div>
            ) : (
              <div className="space-y-4">
                {localMethods.map((method, idx) => (
                  <div
                    key={method.methodId || `new-${idx}`}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-xl border border-slate-200 p-4 bg-slate-50/60"
                  >
                    <div className="lg:col-span-9 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Wallet / Provider Name *
                          </label>
                          <input
                            list={`provider-options-${idx}`}
                            required
                            value={method.provider}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { provider: e.target.value })
                            }
                            placeholder="Easypaisa, JazzCash, Bank..."
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                          <datalist id={`provider-options-${idx}`}>
                            {PRESET_LOCAL_PROVIDERS.map((p) => (
                              <option key={p} value={p} />
                            ))}
                          </datalist>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Account Title / Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={method.accountTitle}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { accountTitle: e.target.value })
                            }
                            placeholder="e.g. CertiShield Technologies"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Mobile / Account / IBAN *
                          </label>
                          <input
                            type="text"
                            required
                            value={method.accountNumber}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { accountNumber: e.target.value })
                            }
                            placeholder="03001234567 or PK..."
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Bank Name (for Bank Transfer)
                          </label>
                          <input
                            type="text"
                            value={method.bankName}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { bankName: e.target.value })
                            }
                            placeholder="Optional (e.g. Meezan Bank / HBL)"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Checkout Instructions
                          </label>
                          <input
                            type="text"
                            value={method.instructions}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { instructions: e.target.value })
                            }
                            placeholder="Include organization name in reference"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={method.isActive}
                            onChange={(e) =>
                              handleUpdateLocalMethod(idx, { isActive: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-slate-300 text-blue-700"
                          />
                          <span>Visible on Public & Checkout Pages</span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">
                            <ImageUp className="h-3.5 w-3.5" />
                            <span>Upload Official Wallet QR</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => void handleUploadLocalQrImage(idx, e)}
                              className="sr-only"
                            />
                          </label>

                          {method.customQrDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdateLocalMethod(idx, {
                                  customQrDataUrl: '',
                                  qrPayload: '',
                                  qrDataUrl: '',
                                });
                                setLocalQrFeedback((prev) => ({
                                  ...prev,
                                  [idx]: 'Switched back to SBP Raast auto QR generation.',
                                }));
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Reset to Auto QR
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveLocalMethod(idx)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                      {localQrFeedback[idx] && (
                        <p className="text-[11px] font-medium text-emerald-700">
                          {localQrFeedback[idx]}
                        </p>
                      )}
                    </div>

                    {/* Auto-Generated or Native Wallet QR Preview */}
                    <div className="lg:col-span-3 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3 text-center">
                      {method.qrDataUrl ? (
                        <>
                          <img
                            src={method.qrDataUrl}
                            alt={`${method.provider} QR`}
                            className="h-32 w-32 object-contain"
                          />
                          <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <QrCode className="h-3 w-3" />
                            <span>
                              {method.customQrDataUrl
                                ? 'Official Wallet QR Ready'
                                : 'Raast SBP QR Ready'}
                            </span>
                          </p>
                        </>
                      ) : (
                        <div className="py-6 text-[11px] text-slate-500 space-y-1">
                          <QrCode className="mx-auto h-7 w-7 text-slate-400" />
                          <p>Save to generate QR or upload wallet QR image</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {settingsErr && <p className="text-xs font-medium text-red-700">{settingsErr}</p>}
            {settingsMsg && (
              <p className="text-xs font-medium text-emerald-700">{settingsMsg}</p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingSettings ? 'Saving & Generating QR...' : 'Save Payment Settings'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* AUDIT LOG VIEWER */}
      {tab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 p-5 flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Search actor email, certificate ID, or summary..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900"
              />
            </div>
            <select
              value={auditAction}
              onChange={(e) => setAuditAction(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="All">All Actions</option>
              <option value="ORG_REGISTERED">ORG_REGISTERED</option>
              <option value="ORG_APPROVED">ORG_APPROVED</option>
              <option value="ORG_SUSPENDED">ORG_SUSPENDED</option>
              <option value="CERT_ISSUED">CERT_ISSUED</option>
              <option value="CERT_BATCH_ISSUED">CERT_BATCH_ISSUED</option>
              <option value="CERT_CORRECTED">CERT_CORRECTED</option>
              <option value="CERT_REVOKED">CERT_REVOKED</option>
              <option value="PAYMENT_VERIFIED_PADDLE">PAYMENT_VERIFIED_PADDLE</option>
              <option value="PAYMENT_VERIFIED_RAZORPAY">PAYMENT_VERIFIED_RAZORPAY</option>
              <option value="LOCAL_PAYMENT_SUBMITTED">LOCAL_PAYMENT_SUBMITTED</option>
              <option value="PAYMENT_VERIFIED_ADMIN">PAYMENT_VERIFIED_ADMIN</option>
              <option value="PAYMENT_REJECTED_ADMIN">PAYMENT_REJECTED_ADMIN</option>
              <option value="WALLET_REQUEST_SUBMITTED">WALLET_REQUEST_SUBMITTED</option>
              <option value="WALLET_REQUEST_ALLOWED">WALLET_REQUEST_ALLOWED</option>
              <option value="DISPUTE_SUBMITTED">DISPUTE_SUBMITTED</option>
            </select>
          </div>
          <div className="divide-y divide-slate-100">
            {auditLogs.map((log) => (
              <div key={log._id} className="px-6 py-4 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-blue-800">{log.action}</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {formatDateTimeShort(log.createdAt)}
                  </span>
                </div>
                <p className="font-medium text-slate-900">{log.summary}</p>
                <p className="text-slate-500">
                  Actor: {log.actorEmail} ({log.actorRole}) · Target: {log.targetType} /{' '}
                  {log.targetId}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DISPUTES TRIAGE */}
      {tab === 'disputes' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-bold text-slate-950">System-Wide Dispute Reports</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {disputes.map((d) => (
              <div key={d._id} className="p-6 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900">
                    {d.certificateId} · {d.category}
                  </span>
                  <span className="font-semibold text-slate-800">{d.status}</span>
                </div>
                <p className="text-slate-700">{d.details}</p>
                <p className="text-slate-500">
                  Reporter: {d.reporterName} ({d.reporterEmail})
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleUpdateDispute(d._id, 'Under Review')}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-800"
                  >
                    Under Review
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateDispute(d._id, 'Resolved')}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateDispute(d._id, 'Dismissed')}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-600"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NOTIFICATIONS LOG */}
      {tab === 'notifications' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-bold text-slate-950">
              Platform Transactional Email Log
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div
                key={n._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-6 py-3.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{n.subject}</p>
                  <p className="text-slate-500">
                    {n.recipientEmail} · {n.template}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-medium text-slate-800">{n.status}</p>
                  <p className="font-mono text-slate-500 tabular-nums">
                    {formatDateTimeShort(n.createdAt)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECURITY RESET TAB */}
      {tab === 'security' && (
        <div className="rounded-2xl border border-red-200 bg-white overflow-hidden">
          <div className="border-b border-red-200 bg-red-50/70 px-6 py-5 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-700 text-white shrink-0">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-red-950">
                  Security Verification: Full Platform Data Reset
                </h2>
                <p className="mt-1 text-xs text-red-900 max-w-2xl leading-relaxed">
                  Authorizing this action permanently clears all registered organizations, issued
                  credentials, operator accounts, payments, and operational logs so you can start
                  with a clean registry.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingBackup}
                onClick={() => void handleDownloadSystemBackup()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-blue-700" />
                <span>{downloadingBackup ? 'Preparing Backup...' : 'Download JSON Backup'}</span>
              </button>
              <span className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 whitespace-nowrap">
                Top Admin Privilege Only
              </span>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <p className="font-bold text-slate-950">What will be permanently deleted:</p>
                <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
                  <li>
                    All Organizations (Pending, Approved, Suspended, Rejected) and their credit
                    quotas
                  </li>
                  <li>All Organization Administrator &amp; Certificate Operator user accounts</li>
                  <li>All Issued &amp; Revoked Certificates and public Verification logs</li>
                  <li>
                    All Payment Orders, Custom Wallet Requests, Disputes, OTP codes, Email logs,
                    and prior Audit logs
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5">
                <p className="font-bold text-emerald-950">Preserved automatically:</p>
                <p className="text-emerald-900 leading-relaxed">
                  Your <strong>System Administrator</strong> account ({user.email}) and gateway
                  settings remain intact so you keep uninterrupted access to configure the fresh
                  platform. Export a JSON backup above before resetting.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <form
                onSubmit={handleSystemReset}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex items-center gap-2 text-slate-950">
                  <LockKeyhole className="h-4 w-4 text-red-700" />
                  <h3 className="text-sm font-bold">Two-Step Administrator Authorization</h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Request a 6-digit email verification code sent to <strong>{user.email}</strong>{' '}
                  and confirm your System Administrator password below to proceed with permanently
                  resetting platform data.
                </p>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Step 1: Email Security Code
                    </span>
                    <button
                      type="button"
                      disabled={sendingResetOtp}
                      onClick={() => void handleRequestResetOtp()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>
                        {sendingResetOtp ? 'Sending Code...' : 'Send 6-Digit Email Code'}
                      </span>
                    </button>
                  </div>

                  {resetOtpMsg && (
                    <p className="text-[11px] font-medium text-emerald-800">{resetOtpMsg}</p>
                  )}

                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoComplete="one-time-code"
                    value={resetOtpCode}
                    onChange={(e) => {
                      setResetOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (resetErr) setResetErr('');
                    }}
                    placeholder="Enter 6-digit code from email"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Step 2: System Administrator Password
                  </label>
                  <div className="relative">
                    <input
                      type={showReversedPassword ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={reversedPassword}
                      onChange={(e) => {
                        setReversedPassword(e.target.value);
                        if (resetErr) setResetErr('');
                      }}
                      placeholder="Enter administrator password"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 font-mono text-sm text-slate-900 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowReversedPassword((v) => !v)}
                      aria-label={showReversedPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      {showReversedPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {resetErr && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  >
                    {resetErr}
                  </div>
                )}

                {resetResult && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs text-emerald-950">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{resetResult.message}</span>
                    </div>
                    <p className="font-mono text-[11px] text-emerald-900 tabular-nums">
                      Removed: {resetResult.deletedCounts.organizations || 0} orgs ·{' '}
                      {resetResult.deletedCounts.users || 0} org users ·{' '}
                      {resetResult.deletedCounts.certificates || 0} certificates ·{' '}
                      {resetResult.deletedCounts.paymentOrders || 0} payments ·{' '}
                      {resetResult.deletedCounts.walletRequests || 0} wallet requests ·{' '}
                      {resetResult.deletedCounts.disputes || 0} disputes
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('organizations')}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      resettingSystem || resetOtpCode.length !== 6 || !reversedPassword
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {resettingSystem ? 'Wiping Platform Data...' : 'Verify & Delete All Data'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* REJECT / SUSPEND ORG MODAL */}
      {statusModalOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-950">
                {statusModalOrg.targetStatus} Organization
              </h3>
              <button
                type="button"
                onClick={() => setStatusModalOrg(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReasonOrgStatus} className="p-6 space-y-4">
              <p className="text-xs text-slate-700">
                Provide an audit reason for marking{' '}
                <strong>{statusModalOrg.org.name}</strong> as {statusModalOrg.targetStatus}.
              </p>
              <textarea
                rows={3}
                required
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Reason..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              {statusErr && <p className="text-xs font-medium text-red-700">{statusErr}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusModalOrg(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  Confirm {statusModalOrg.targetStatus}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT PAYMENT REASON MODAL */}
      {rejectModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-950">
                Reject Payment {rejectModalOrder.orderRef}
              </h3>
              <button
                type="button"
                onClick={() => setRejectModalOrder(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleRejectPayment} className="p-6 space-y-4">
              <p className="text-xs text-slate-700">
                Provide a clear reason why{' '}
                <strong>
                  {rejectModalOrder.localProvider} ({rejectModalOrder.transactionId})
                </strong>{' '}
                from <strong>{rejectModalOrder.organizationName}</strong> is being declined.
              </p>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Transaction ID not found in statement or amount mismatch"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              {paymentErr && <p className="text-xs font-medium text-red-700">{paymentErr}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModalOrder(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingPaymentId === rejectModalOrder._id}
                  className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  {processingPaymentId === rejectModalOrder._id ? 'Rejecting...' : 'Reject Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ALLOW CUSTOM WALLET & GENERATE QR MODAL */}
      {allowModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Allow {allowModalReq.requestedWalletName}
                </h3>
                <p className="text-xs text-slate-500">
                  Requested by {allowModalReq.organizationName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllowModalReq(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAllowWalletSubmit} className="p-6 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                User Message: &quot;{allowModalReq.userMessage}&quot;
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Receiving Account Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={allowForm.accountTitle}
                    onChange={(e) => setAllowForm({ ...allowForm, accountTitle: e.target.value })}
                    placeholder="e.g. CertiShield Registry"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Wallet / Account / IBAN Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={allowForm.accountNumber}
                    onChange={(e) => setAllowForm({ ...allowForm, accountNumber: e.target.value })}
                    placeholder="03XX-XXXXXXX or PK..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={allowForm.bankName}
                    onChange={(e) => setAllowForm({ ...allowForm, bankName: e.target.value })}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Instructions (Optional)
                  </label>
                  <input
                    type="text"
                    value={allowForm.instructions}
                    onChange={(e) => setAllowForm({ ...allowForm, instructions: e.target.value })}
                    placeholder="Send screenshot/TID after transfer"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">
                      Official Wallet QR Screenshot (Optional)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Upload a screenshot from your JazzCash, Easypaisa, or Bank app so their exact
                      native QR renders, or leave blank to auto-generate an SBP Raast QR.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 whitespace-nowrap">
                    <ImageUp className="h-3.5 w-3.5" />
                    <span>Upload QR Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadAllowWalletQrImage(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
                {allowForm.qrDecodeNote && (
                  <p className="text-[11px] font-semibold text-emerald-700">
                    {allowForm.qrDecodeNote}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowForm.publishPublicly}
                  onChange={(e) =>
                    setAllowForm({ ...allowForm, publishPublicly: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Also add this wallet to public payment options for all organizations</span>
              </label>

              {walletActionErr && (
                <p className="text-xs font-medium text-red-700">{walletActionErr}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAllowModalReq(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingWalletId === allowModalReq._id}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  {processingWalletId === allowModalReq._id
                    ? 'Generating QR...'
                    : 'Allow Wallet & Generate QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DECLINE WALLET REQUEST MODAL */}
      {declineModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-950">
                Decline {declineModalReq.requestedWalletName}
              </h3>
              <button
                type="button"
                onClick={() => setDeclineModalReq(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleDeclineWalletSubmit} className="p-6 space-y-4">
              <textarea
                rows={3}
                required
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Explain which supported wallets to use instead..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              {walletActionErr && (
                <p className="text-xs font-medium text-red-700">{walletActionErr}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeclineModalReq(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingWalletId === declineModalReq._id}
                  className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  Decline Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SINGLE ORGANIZATION DELETE CONFIRMATION MODAL */}
      {deleteModalOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-red-100 bg-red-50/70 px-6 py-4">
              <h3 className="text-base font-bold text-red-950">
                Delete Organization Permanently
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModalOrg(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-red-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Are you sure you want to permanently remove{' '}
                <strong className="text-slate-950">{deleteModalOrg.name}</strong> (
                <span className="font-mono">{deleteModalOrg.domain}</span>)?
              </p>
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900 leading-relaxed">
                This deletes only this organization and its associated accounts, issued
                certificates, payment orders, wallet requests, and logs. All other organizations
                remain intact.
              </div>
              {deleteOrgErr && <p className="font-medium text-red-700">{deleteOrgErr}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteModalOrg(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingOrg}
                  onClick={() => void handleDeleteOrganization()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingOrg ? 'Deleting...' : 'Delete Organization'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENT TRANSFER RECEIPT LIGHTBOX MODAL */}
      {receiptPreviewOrder && receiptPreviewOrder.receiptImageDataUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Transfer Receipt: {receiptPreviewOrder.orderRef}
                </h3>
                <p className="text-xs text-slate-500">
                  {receiptPreviewOrder.organizationName} · TID:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {receiptPreviewOrder.transactionId}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptPreviewOrder(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-slate-100 p-4 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={receiptPreviewOrder.receiptImageDataUrl}
                alt={`Transfer receipt for ${receiptPreviewOrder.orderRef}`}
                className="max-h-[65vh] w-auto rounded-xl border border-slate-200 bg-white shadow-sm object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
