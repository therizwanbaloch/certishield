import {
  AlertCircle,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  Key,
  Layers,
  Mail,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  apiRequest,
  formatDateShort,
  formatDateTimeShort,
  validateEmailClient,
} from '../lib/api';
import type {
  AuditLogEntry,
  AuthUser,
  CertificateRecord,
  DisputeReport,
  NotificationLogEntry,
  OperatorAccount,
  Organization,
  PackageTier,
  PackageTierId,
  PaymentOrder,
  PublicPaymentMethodsResponse,
  WalletRequest,
} from '../types';
import { buildAdminVerificationMailto, CheckoutModal } from './CheckoutModal';
import { QrLabelModal } from './QrLabelModal';

type OrgSection =
  | 'overview'
  | 'certificates'
  | 'batch'
  | 'packages'
  | 'team'
  | 'disputes'
  | 'settings';

interface OrgDashboardProps {
  user: AuthUser;
  organization: Organization | null;
  onOrganizationUpdated: (org: Organization) => void;
  onOpenPackagesPage: () => void;
}

export function OrgDashboard({
  user,
  organization,
  onOrganizationUpdated,
  onOpenPackagesPage,
}: OrgDashboardProps) {
  const [section, setSection] = useState<OrgSection>('overview');
  const [org, setOrg] = useState<Organization | null>(organization);
  const [tier, setTier] = useState<PackageTier | null>(null);
  const [stats, setStats] = useState<{
    totalCertificates: number;
    validCount: number;
    revokedCount: number;
    expiredCount: number;
    verificationCount: number;
    openDisputes: number;
    activeOperators: number;
    remainingQuota: number | null;
  }>({
    totalCertificates: 0,
    validCount: 0,
    revokedCount: 0,
    expiredCount: 0,
    verificationCount: 0,
    openDisputes: 0,
    activeOperators: 0,
    remainingQuota: 0,
  });
  const [recentAudit, setRecentAudit] = useState<AuditLogEntry[]>([]);

  // Certificates state
  const [certs, setCerts] = useState<CertificateRecord[]>([]);
  const [certSearch, setCertSearch] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState('All');
  const [certTypeFilter, setCertTypeFilter] = useState('All');
  const [loadingCerts, setLoadingCerts] = useState(false);

  // Modals
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [qrCert, setQrCert] = useState<CertificateRecord | null>(null);
  const [correctCert, setCorrectCert] = useState<CertificateRecord | null>(null);
  const [revokeCert, setRevokeCert] = useState<CertificateRecord | null>(null);

  // Issue form
  const [issueForm, setIssueForm] = useState({
    certificateId: '',
    holderName: '',
    holderEmail: '',
    title: '',
    type: 'Professional Certification',
    issueDate: new Date().toISOString().slice(0, 10),
    completionDate: '',
    expiryDate: '',
    description: '',
  });
  const [issueError, setIssueError] = useState('');
  const [issuing, setIssuing] = useState(false);

  // Correction form
  const [correctionForm, setCorrectionForm] = useState({
    holderName: '',
    title: '',
    type: 'Professional Certification',
    description: '',
    completionDate: '',
    expiryDate: '',
    correctionReason: '',
  });
  const [correctionError, setCorrectionError] = useState('');
  const [correcting, setCorrecting] = useState(false);

  // Revoke form
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState('');
  const [revoking, setRevoking] = useState(false);

  // Batch CSV state
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [batchResult, setBatchResult] = useState<{
    createdCount: number;
    skippedCount: number;
    createdIds: string[];
    createdCertificates?: Array<{
      certificateId: string;
      publicToken: string;
      holderName: string;
      title: string;
      issueDate: string;
      verifyUrl: string;
    }>;
    skipped: Array<{ row: number; reason: string }>;
  } | null>(null);
  const [copiedBatchId, setCopiedBatchId] = useState<string | null>(null);
  const [batchError, setBatchError] = useState('');
  const [batchSubmitting, setBatchSubmitting] = useState(false);

  // Team state
  const [operators, setOperators] = useState<OperatorAccount[]>([]);
  const [opName, setOpName] = useState('');
  const [opEmail, setOpEmail] = useState('');
  const [opPassword, setOpPassword] = useState('');
  const [opError, setOpError] = useState('');
  const [opSuccess, setOpSuccess] = useState('');

  // Disputes & Notifications
  const [disputes, setDisputes] = useState<DisputeReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);

  // Settings & API key
  const [profileForm, setProfileForm] = useState({
    website: organization?.website || '',
    country: organization?.country || '',
    contactEmail: organization?.contactEmail || '',
    description: organization?.description || '',
  });
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [generatedApiKey, setGeneratedApiKey] = useState('');

  // Billing & Credits state
  const [allPackages, setAllPackages] = useState<PackageTier[]>([]);
  const [paymentOrders, setPaymentOrders] = useState<PaymentOrder[]>([]);
  const [walletRequests, setWalletRequests] = useState<WalletRequest[]>([]);
  const [adminPaymentEmail, setAdminPaymentEmail] = useState('');
  const [checkoutTier, setCheckoutTier] = useState<PackageTierId | null>(null);
  const [billingMessage, setBillingMessage] = useState('');

  const isOrgAdmin = user.role === 'Organization Administrator';

  const loadOverview = useCallback(async () => {
    const res = await apiRequest<{
      organization: Organization;
      tier: PackageTier;
      stats: typeof stats;
      recentAudit: AuditLogEntry[];
    }>('/org/overview');
    setOrg(res.organization);
    setTier(res.tier);
    setStats(res.stats);
    setRecentAudit(res.recentAudit);
    setProfileForm({
      website: res.organization.website || '',
      country: res.organization.country || '',
      contactEmail: res.organization.contactEmail || '',
      description: res.organization.description || '',
    });
    onOrganizationUpdated(res.organization);
  }, [onOrganizationUpdated]);

  const loadCertificates = useCallback(async () => {
    setLoadingCerts(true);
    try {
      const params = new URLSearchParams();
      if (certSearch.trim()) params.set('q', certSearch.trim());
      if (certStatusFilter !== 'All') params.set('status', certStatusFilter);
      if (certTypeFilter !== 'All') params.set('type', certTypeFilter);
      const res = await apiRequest<{ certificates: CertificateRecord[] }>(
        `/org/certificates?${params.toString()}`
      );
      setCerts(res.certificates);
    } finally {
      setLoadingCerts(false);
    }
  }, [certSearch, certStatusFilter, certTypeFilter]);

  const loadBillingData = useCallback(async () => {
    const [pkgRes, payRes, methodsRes, walletRes] = await Promise.all([
      apiRequest<{ packages: PackageTier[] }>('/packages'),
      isOrgAdmin
        ? apiRequest<{ orders: PaymentOrder[] }>('/org/payments')
        : Promise.resolve({ orders: [] }),
      apiRequest<PublicPaymentMethodsResponse>('/payments/methods').catch(() => null),
      isOrgAdmin
        ? apiRequest<{ requests: WalletRequest[] }>('/org/wallet-requests').catch(() => ({
            requests: [],
          }))
        : Promise.resolve({ requests: [] }),
    ]);
    setAllPackages(pkgRes.packages);
    setPaymentOrders(payRes.orders);
    setWalletRequests(walletRes.requests || []);
    if (methodsRes?.adminContactEmail) {
      setAdminPaymentEmail(methodsRes.adminContactEmail);
    }
  }, [isOrgAdmin]);

  useEffect(() => {
    void loadOverview();
    apiRequest<{ packages: PackageTier[] }>('/packages')
      .then((r) => setAllPackages(r.packages))
      .catch(() => {});
  }, [loadOverview]);

  useEffect(() => {
    if (section === 'certificates') {
      void loadCertificates();
    } else if (section === 'packages') {
      void loadBillingData();
    } else if (section === 'team' && isOrgAdmin) {
      apiRequest<{ operators: OperatorAccount[] }>('/org/operators')
        .then((r) => setOperators(r.operators))
        .catch(() => {});
    } else if (section === 'disputes') {
      Promise.all([
        apiRequest<{ disputes: DisputeReport[] }>('/org/disputes'),
        apiRequest<{ notifications: NotificationLogEntry[] }>('/org/notifications'),
      ])
        .then(([d, n]) => {
          setDisputes(d.disputes);
          setNotifications(n.notifications);
        })
        .catch(() => {});
    }
  }, [section, isOrgAdmin, loadCertificates, loadBillingData]);

  const handleIssueCertificate = async (e: FormEvent) => {
    e.preventDefault();
    setIssueError('');
    if (issueForm.holderEmail.trim()) {
      const check = validateEmailClient(issueForm.holderEmail);
      if (!check.valid) {
        setIssueError(check.error || 'Invalid holder email.');
        return;
      }
    }
    setIssuing(true);
    try {
      await apiRequest('/org/certificates', {
        method: 'POST',
        body: {
          ...issueForm,
          completionDate: issueForm.completionDate || null,
          expiryDate: issueForm.expiryDate || null,
        },
      });
      setShowIssueModal(false);
      setIssueForm({
        certificateId: '',
        holderName: '',
        holderEmail: '',
        title: '',
        type: 'Professional Certification',
        issueDate: new Date().toISOString().slice(0, 10),
        completionDate: '',
        expiryDate: '',
        description: '',
      });
      await Promise.all([loadOverview(), loadCertificates()]);
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : 'Unable to issue certificate.');
    } finally {
      setIssuing(false);
    }
  };

  const handleOpenCorrection = (cert: CertificateRecord) => {
    setCorrectCert(cert);
    setCorrectionError('');
    setCorrectionForm({
      holderName: cert.holderName,
      title: cert.title,
      type: cert.type,
      description: cert.description || '',
      completionDate: cert.completionDate ? cert.completionDate.slice(0, 10) : '',
      expiryDate: cert.expiryDate ? cert.expiryDate.slice(0, 10) : '',
      correctionReason: '',
    });
  };

  const handleSubmitCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!correctCert) return;
    setCorrectionError('');
    setCorrecting(true);
    try {
      await apiRequest(`/org/certificates/${correctCert._id}`, {
        method: 'PATCH',
        body: {
          ...correctionForm,
          completionDate: correctionForm.completionDate || null,
          expiryDate: correctionForm.expiryDate || null,
        },
      });
      setCorrectCert(null);
      await Promise.all([loadOverview(), loadCertificates()]);
    } catch (err) {
      setCorrectionError(err instanceof Error ? err.message : 'Correction failed.');
    } finally {
      setCorrecting(false);
    }
  };

  const handleSubmitRevoke = async (e: FormEvent) => {
    e.preventDefault();
    if (!revokeCert) return;
    setRevokeError('');
    setRevoking(true);
    try {
      await apiRequest(`/org/certificates/${revokeCert._id}/revoke`, {
        method: 'POST',
        body: { reason: revokeReason },
      });
      setRevokeCert(null);
      setRevokeReason('');
      await Promise.all([loadOverview(), loadCertificates()]);
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : 'Revocation failed.');
    } finally {
      setRevoking(false);
    }
  };

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const parseCsvRows = (text: string) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return [];
    const headers = splitCsvLine(lines[0]).map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const cols = splitCsvLine(line);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] || '';
      });
      return row;
    });
  };

  const handleCsvFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setBatchError('');
    setBatchResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadCsvTemplate = () => {
    const sample =
      'holderName,holderEmail,title,type,issueDate,completionDate,expiryDate,description\n' +
      'Zainab Malik,zainab.malik@example.org,Full-Stack MERN Engineering,Course Completion,2026-12-01,2026-11-28,,Completed capstone architecture\n' +
      'Omar Khalid,omar.khalid@example.org,Cloud Security Fundamentals,Professional Certification,2026-12-01,2026-11-25,2029-12-01,Passed practical audit';
    const blob = new Blob([sample], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'certishield-batch-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBatchResultsCsv = () => {
    if (!batchResult?.createdCertificates || batchResult.createdCertificates.length === 0) return;
    const esc = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const header = 'certificateId,holderName,title,issueDate,verifyUrl';
    const lines = batchResult.createdCertificates.map((c) =>
      [esc(c.certificateId), esc(c.holderName), esc(c.title), esc(c.issueDate), esc(c.verifyUrl)].join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certishield-issued-batch-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyBatchUrl = async (certId: string, verifyUrl: string) => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopiedBatchId(certId);
      setTimeout(() => setCopiedBatchId(null), 1600);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleBatchSubmit = async () => {
    setBatchError('');
    setBatchResult(null);
    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      setBatchError('Provide a CSV header row and at least one certificate data row.');
      return;
    }
    setBatchSubmitting(true);
    try {
      const res = await apiRequest<{
        createdCount: number;
        skippedCount: number;
        createdIds: string[];
        createdCertificates?: Array<{
          certificateId: string;
          publicToken: string;
          holderName: string;
          title: string;
          issueDate: string;
          verifyUrl: string;
        }>;
        skipped: Array<{ row: number; reason: string }>;
      }>('/org/certificates/batch', {
        method: 'POST',
        body: { rows },
      });
      setBatchResult(res);
      await loadOverview();
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch issuance failed.');
    } finally {
      setBatchSubmitting(false);
    }
  };

  const handleCreateOperator = async (e: FormEvent) => {
    e.preventDefault();
    setOpError('');
    setOpSuccess('');
    const check = validateEmailClient(opEmail);
    if (!check.valid) {
      setOpError(check.error || 'Invalid operator email.');
      return;
    }
    try {
      await apiRequest('/org/operators', {
        method: 'POST',
        body: { fullName: opName, email: check.normalized, password: opPassword },
      });
      setOpName('');
      setOpEmail('');
      setOpPassword('');
      setOpSuccess('Certificate Operator account created.');
      const res = await apiRequest<{ operators: OperatorAccount[] }>('/org/operators');
      setOperators(res.operators);
      await loadOverview();
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Unable to add operator.');
    }
  };

  const handleToggleOperator = async (op: OperatorAccount) => {
    await apiRequest(`/org/operators/${op._id}`, {
      method: 'PATCH',
      body: { isActive: !op.isActive },
    });
    const res = await apiRequest<{ operators: OperatorAccount[] }>('/org/operators');
    setOperators(res.operators);
    await loadOverview();
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    const check = validateEmailClient(profileForm.contactEmail);
    if (!check.valid) {
      setProfileErr(check.error || 'Invalid contact email.');
      return;
    }
    try {
      const res = await apiRequest<{ organization: Organization }>('/org/profile', {
        method: 'PATCH',
        body: { ...profileForm, contactEmail: check.normalized },
      });
      setOrg(res.organization);
      onOrganizationUpdated(res.organization);
      setProfileMsg('Organization profile saved.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleRotateApiKey = async () => {
    setProfileErr('');
    try {
      const res = await apiRequest<{ apiKey: string }>('/org/api-key', { method: 'POST' });
      setGeneratedApiKey(res.apiKey);
      await loadOverview();
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to generate API key.');
    }
  };

  const handleOpenCheckout = async (tierId: PackageTierId) => {
    setBillingMessage('');
    if (allPackages.length === 0) {
      try {
        const res = await apiRequest<{ packages: PackageTier[] }>('/packages');
        setAllPackages(res.packages);
      } catch {
        // Proceed with fallback empty array handled by CheckoutModal
      }
    }
    setCheckoutTier(tierId);
  };

  const handleResolveDispute = async (id: string, status: DisputeReport['status']) => {
    await apiRequest(`/org/disputes/${id}`, {
      method: 'PATCH',
      body: { status, resolutionNote: `Marked ${status} by ${user.email}` },
    });
    const res = await apiRequest<{ disputes: DisputeReport[] }>('/org/disputes');
    setDisputes(res.disputes);
    await loadOverview();
  };

  const sidebarItems: Array<{ id: OrgSection; label: string; icon: typeof Layers; adminOnly?: boolean }> = [
    { id: 'overview', label: 'Overview', icon: Layers },
    { id: 'certificates', label: 'Certificates', icon: QrCode },
    { id: 'batch', label: 'Batch CSV', icon: FileSpreadsheet },
    { id: 'packages', label: 'Credits & Billing', icon: CreditCard },
    { id: 'team', label: 'Operators', icon: Users, adminOnly: true },
    { id: 'disputes', label: 'Disputes & Mail', icon: Mail },
    { id: 'settings', label: 'Settings & API', icon: Settings, adminOnly: true },
  ];

  const remainingCredits = org?.isUnlimited
    ? null
    : Math.max(0, (org?.certificateQuota || 0) - (org?.certificatesUsed || 0));
  const quotaPercent = org?.isUnlimited
    ? 100
    : org
      ? Math.min(100, Math.round((org.certificatesUsed / Math.max(1, org.certificateQuota)) * 100))
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Contextual Top Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Issuer Portal</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-slate-900">{org?.name || 'Organization'}</span>
            <span aria-hidden="true">·</span>
            <span>{user.role}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                org?.status === 'Approved'
                  ? 'font-semibold text-emerald-700'
                  : org?.status === 'Pending'
                    ? 'font-semibold text-amber-700'
                    : 'font-semibold text-red-700'
              }
            >
              Status: {org?.status || 'Pending'}
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-slate-950">
            {org?.name || 'Organization Workspace'}
          </h1>
        </div>

        <button
          type="button"
          disabled={org?.status !== 'Approved'}
          onClick={() => {
            setIssueError('');
            setShowIssueModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Issue Certificate</span>
        </button>
      </div>

      {/* Pending / Suspended Org Enforcement Banner (BR-01) */}
      {org && org.status !== 'Approved' && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Certificate issuance is locked while your organization status is {org.status}.
            </p>
            <p className="mt-1 leading-relaxed">
              {org.status === 'Pending'
                ? 'A System Administrator must review and approve your organization before credentials can be issued.'
                : org.rejectionReason || 'Contact the CertiShield System Administrator for review.'}
            </p>
          </div>
        </div>
      )}

      {/* Pending Paid Package Checkout Banner */}
      {org && org.pendingRequestedTier && isOrgAdmin && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
          <div>
            <p className="font-semibold">
              Payment required to unlock your requested {org.pendingRequestedTier} package
            </p>
            <p className="mt-0.5 text-blue-900">
              Your workspace is currently limited to Starter 20 free credits (max 20 certificates).
              Complete payment to unlock {org.pendingRequestedTier} and issue higher volumes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleOpenCheckout(org.pendingRequestedTier as PackageTierId)}
            className="rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Pay for {org.pendingRequestedTier}
          </button>
        </div>
      )}

      {/* Exhausted Credits Renewal Alert */}
      {org && !org.isUnlimited && remainingCredits !== null && remainingCredits === 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <div>
            <p className="font-semibold">Certificate credits exhausted (0 remaining)</p>
            <p className="mt-0.5">
              Renew a credit pack or upgrade to Enterprise Unlimited to continue issuing
              certificates.
            </p>
          </div>
          {isOrgAdmin && (
            <button
              type="button"
              onClick={() => void handleOpenCheckout('Growth 100')}
              className="rounded-xl bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 whitespace-nowrap"
            >
              Renew Credits Now
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-2">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto" aria-label="Organization Sections">
            {sidebarItems
              .filter((item) => !item.adminOnly || isOrgAdmin)
              .map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </aside>

        {/* Main Content Viewport */}
        <main className="lg:col-span-9 space-y-6">
          {section === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Valid Credentials</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                    {stats.validCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Revoked</p>
                  <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
                    {stats.revokedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Expired</p>
                  <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                    {stats.expiredCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Public Verifications</p>
                  <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                    {stats.verificationCount}
                  </p>
                </div>
              </div>

              {/* Quota Meter (FR-46) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">
                      Credit Balance: {org?.packageTier}
                      {org?.isUnlimited ? ' (Unlimited Active)' : ''}
                    </h2>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {org?.isUnlimited
                        ? `${org.certificatesUsed.toLocaleString()} issued · Unlimited certificate credits active`
                        : `${org?.certificatesUsed.toLocaleString()} issued · ${(
                            remainingCredits ?? 0
                          ).toLocaleString()} remaining of ${org?.certificateQuota.toLocaleString()} credits`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('packages')}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {org?.isUnlimited ? 'Billing History' : 'Buy / Renew Credits'}
                  </button>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full transition-all ${
                      org?.isUnlimited
                        ? 'bg-emerald-600'
                        : remainingCredits === 0
                          ? 'bg-red-600'
                          : 'bg-blue-700'
                    }`}
                    style={{ width: `${quotaPercent}%` }}
                  />
                </div>
              </div>

              {/* Recent Organization Audit Trail */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-6 py-4">
                  <h2 className="text-base font-bold text-slate-950">Recent Audit Activity</h2>
                </div>
                {recentAudit.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">No audit events recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentAudit.map((entry) => (
                      <div
                        key={entry._id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-6 py-3.5 text-xs"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{entry.summary}</p>
                          <p className="text-slate-500">
                            {entry.actorEmail} · {entry.action}
                          </p>
                        </div>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          {formatDateTimeShort(entry.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {section === 'certificates' && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 p-5 flex flex-col sm:flex-row gap-3 justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={certSearch}
                    onChange={(e) => setCertSearch(e.target.value)}
                    placeholder="Search ID, holder name, or title..."
                    className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={certStatusFilter}
                    onChange={(e) => setCertStatusFilter(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Valid">Valid</option>
                    <option value="Revoked">Revoked</option>
                    <option value="Expired">Expired</option>
                  </select>
                  <select
                    value={certTypeFilter}
                    onChange={(e) => setCertTypeFilter(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                  >
                    <option value="All">All Types</option>
                    <option value="Professional Certification">Professional Certification</option>
                    <option value="Course Completion">Course Completion</option>
                    <option value="Academic Degree">Academic Degree</option>
                    <option value="Compliance Audit">Compliance Audit</option>
                    <option value="Workshop">Workshop</option>
                  </select>
                </div>
              </div>

              {loadingCerts ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Loading certificates...
                </div>
              ) : certs.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">No certificates found</p>
                  <p className="text-xs text-slate-500">
                    Issue your first credential or clear active filters to view records.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Certificate ID</th>
                        <th className="px-4 py-3">Holder & Title</th>
                        <th className="px-4 py-3">Issued</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {certs.map((c) => (
                        <tr key={c._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {c.certificateId}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{c.holderName}</p>
                            <p className="text-slate-500 truncate max-w-[240px]">{c.title}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateShort(c.issueDate)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                c.effectiveStatus === 'Valid'
                                  ? 'text-emerald-700'
                                  : c.effectiveStatus === 'Expired'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {c.effectiveStatus === 'Valid' ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <Ban className="h-3.5 w-3.5" />
                              )}
                              <span>{c.effectiveStatus}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setQrCert(c)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                QR Label
                              </button>
                              {isOrgAdmin && c.status !== 'Revoked' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenCorrection(c)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Correct</span>
                                </button>
                              )}
                              {c.status !== 'Revoked' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevokeCert(c);
                                    setRevokeReason('');
                                    setRevokeError('');
                                  }}
                                  className="rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {section === 'batch' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">
                      Automated Batch CSV Issuance & QR Generator
                    </h2>
                    <p className="text-xs text-slate-600">
                      Upload a CSV roster (up to 250 holders per batch) to automatically mint IDs,
                      SHA-256 digests, and individual scannable QR verification codes in one run.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download CSV Template</span>
                  </button>
                </div>

                {tier && !tier.batchCsv && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
                    <span>
                      Automated Batch CSV issuance requires <strong>Growth 100</strong>,{' '}
                      <strong>Scale 500</strong>, or <strong>Enterprise Unlimited</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenCheckout('Growth 100')}
                      className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      Upgrade to Growth 100
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  <label className="flex cursor-pointer flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-3.5 hover:border-blue-600 hover:bg-blue-50/30 transition-colors">
                    <div className="flex items-center gap-3">
                      <FileSpreadsheet className="h-5 w-5 text-blue-700 shrink-0" />
                      <div className="text-xs">
                        <p className="font-semibold text-slate-900">
                          {csvFileName ? `Loaded: ${csvFileName}` : 'Choose a .csv student or holder roster'}
                        </p>
                        <p className="text-slate-500">
                          Columns: holderName, holderEmail, title, type, issueDate, completionDate,
                          expiryDate, description
                        </p>
                      </div>
                    </div>
                    <span className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      Browse CSV
                    </span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleCsvFileUpload}
                      className="sr-only"
                    />
                  </label>

                  <textarea
                    rows={7}
                    value={csvText}
                    onChange={(e) => {
                      setCsvText(e.target.value);
                      if (batchError) setBatchError('');
                    }}
                    placeholder="holderName,holderEmail,title,type,issueDate,completionDate,expiryDate,description"
                    className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-900"
                  />
                </div>

                {/* Live CSV Parsed Preview */}
                {(() => {
                  const previewRows = parseCsvRows(csvText);
                  if (previewRows.length === 0) return null;
                  const exceedsQuota =
                    remainingCredits !== null && previewRows.length > remainingCredits;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 tabular-nums">
                          Parsed Preview: {previewRows.length} certificate row(s) detected
                        </span>
                        {exceedsQuota ? (
                          <span className="font-semibold text-red-700 tabular-nums">
                            Batch requires {previewRows.length} credits, but {remainingCredits}{' '}
                            remain.
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium tabular-nums">
                            {org?.isUnlimited
                              ? 'Unlimited credits available'
                              : `${remainingCredits ?? 0} credits available`}
                          </span>
                        )}
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                            <tr>
                              <th className="px-3 py-2">#</th>
                              <th className="px-3 py-2">Holder Name</th>
                              <th className="px-3 py-2">Credential Title</th>
                              <th className="px-3 py-2">Issue Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {previewRows.slice(0, 6).map((r, i) => (
                              <tr key={i}>
                                <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">
                                  {i + 1}
                                </td>
                                <td className="px-3 py-2 font-medium text-slate-900">
                                  {r.holderName || '(missing)'}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {r.title || '(missing)'}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-600 tabular-nums">
                                  {r.issueDate || 'Auto'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {previewRows.length > 6 && (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Showing first 6 of {previewRows.length} parsed rows.
                        </p>
                      )}
                    </div>
                  );
                })()}

                {batchError && <p className="text-xs font-medium text-red-700">{batchError}</p>}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={batchSubmitting || org?.status !== 'Approved' || Boolean(tier && !tier.batchCsv)}
                    onClick={() => void handleBatchSubmit()}
                    className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    {batchSubmitting
                      ? 'Generating Certificates & QR Records...'
                      : 'Issue Batch & Generate QRs'}
                  </button>
                </div>
              </div>

              {batchResult && (
                <div className="rounded-2xl border border-emerald-200 bg-white overflow-hidden">
                  <div className="border-b border-emerald-200 bg-emerald-50/70 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-emerald-950 tabular-nums">
                        Batch Complete: {batchResult.createdCount} issued, {batchResult.skippedCount}{' '}
                        skipped
                      </p>
                      <p className="text-xs text-emerald-800">
                        Each issued certificate now has an active public QR verification link.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {batchResult.createdCertificates &&
                        batchResult.createdCertificates.length > 0 && (
                          <button
                            type="button"
                            onClick={handleDownloadBatchResultsCsv}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Export IDs & Verify URLs (.csv)</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setSection('certificates')}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Open Certificates Ledger
                      </button>
                    </div>
                  </div>

                  {batchResult.skipped.length > 0 && (
                    <div className="border-b border-slate-200 bg-red-50/50 px-6 py-3 text-xs text-red-800 space-y-1">
                      {batchResult.skipped.map((s) => (
                        <p key={s.row}>
                          Row {s.row}: {s.reason}
                        </p>
                      ))}
                    </div>
                  )}

                  {batchResult.createdCertificates &&
                    batchResult.createdCertificates.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                            <tr>
                              <th className="px-5 py-3">Certificate ID</th>
                              <th className="px-5 py-3">Holder & Credential</th>
                              <th className="px-5 py-3 text-right">QR & Verification Link</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {batchResult.createdCertificates.map((created) => (
                              <tr key={created.certificateId}>
                                <td className="px-5 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                  {created.certificateId}
                                </td>
                                <td className="px-5 py-3">
                                  <p className="font-semibold text-slate-900">
                                    {created.holderName}
                                  </p>
                                  <p className="text-slate-500">{created.title}</p>
                                </td>
                                <td className="px-5 py-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyBatchUrl(
                                          created.certificateId,
                                          created.verifyUrl
                                        )
                                      }
                                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                                    >
                                      {copiedBatchId === created.certificateId
                                        ? 'Copied Link'
                                        : 'Copy Link'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQrCert({
                                          _id: created.certificateId,
                                          certificateId: created.certificateId,
                                          organizationId: org?._id || '',
                                          holderName: created.holderName,
                                          title: created.title,
                                          type: 'Course Completion',
                                          description: '',
                                          organizationName: org?.name || 'Issuing Institution',
                                          issueDate: created.issueDate,
                                          publicToken: created.publicToken,
                                          documentHash: '',
                                          status: 'Valid',
                                          effectiveStatus: 'Valid',
                                          issuedByEmail: user.email,
                                          createdAt: created.issueDate,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 font-semibold text-white hover:bg-blue-800"
                                    >
                                      <QrCode className="h-3.5 w-3.5" />
                                      <span>QR Label</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {section === 'packages' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-950">
                      Certificate Credits & Package Renewal
                    </h2>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Active tier: <strong>{org?.packageTier}</strong> ·{' '}
                      {org?.isUnlimited
                        ? `${org.certificatesUsed.toLocaleString()} issued · Unlimited remaining`
                        : `${org?.certificatesUsed.toLocaleString()} used · ${(
                            remainingCredits ?? 0
                          ).toLocaleString()} credits remaining`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPackagesPage}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Full Comparison Matrix
                  </button>
                </div>

                {billingMessage && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
                    {billingMessage}
                  </div>
                )}

                {isOrgAdmin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {allPackages.map((pkg) => {
                      const active =
                        org?.packageTier === pkg.id ||
                        (pkg.isUnlimited && Boolean(org?.isUnlimited));
                      const isFree = pkg.priceMonthly <= 0;
                      return (
                        <div
                          key={pkg.id}
                          className={`rounded-xl border p-4 flex items-center justify-between gap-3 ${
                            active ? 'border-blue-700 bg-blue-50/40' : 'border-slate-200'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900">{pkg.name}</p>
                            <p className="text-xs text-slate-600 tabular-nums">
                              {pkg.isUnlimited
                                ? `Unlimited credits · $${pkg.priceMonthly} / PKR ${pkg.pricePkr.toLocaleString()}`
                                : pkg.priceMonthly > 0
                                  ? `+${pkg.quota.toLocaleString()} credits · $${pkg.priceMonthly} / PKR ${pkg.pricePkr.toLocaleString()}`
                                  : `${pkg.quota} credits · Free Trial`}
                            </p>
                          </div>
                          {isFree ? (
                            <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 whitespace-nowrap">
                              {active ? 'Active Trial' : 'Included'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleOpenCheckout(pkg.id)}
                              className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                            >
                              {active ? 'Renew Credits' : 'Buy / Activate'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Only Organization Administrators may purchase or renew certificate credit packs.
                  </p>
                )}
              </div>

              {isOrgAdmin && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-950">
                      Payment & Credit Verification History
                    </h3>
                    {adminPaymentEmail && (
                      <span className="text-xs text-slate-500">
                        Admin Verification Email:{' '}
                        <strong className="text-slate-800">{adminPaymentEmail}</strong>
                      </span>
                    )}
                  </div>
                  {paymentOrders.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500">
                      No payment orders submitted yet. Paid credit packs unlock Batch CSV, Partner
                      API, or Unlimited issuance.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                          <tr>
                            <th className="px-5 py-3">Order Ref</th>
                            <th className="px-5 py-3">Package</th>
                            <th className="px-5 py-3">Method & Ref</th>
                            <th className="px-5 py-3">Amount</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Follow-Up</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {paymentOrders.map((o) => (
                            <tr key={o._id}>
                              <td className="px-5 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                {o.orderRef}
                              </td>
                              <td className="px-5 py-3">
                                <p className="font-semibold text-slate-900">{o.packageTier}</p>
                                <p className="text-slate-500 tabular-nums">
                                  {o.grantsUnlimited
                                    ? 'Unlimited credits'
                                    : `+${o.creditsToGrant.toLocaleString()} credits`}
                                </p>
                              </td>
                              <td className="px-5 py-3">
                                <p className="font-medium text-slate-900">
                                  {o.gateway === 'paddle'
                                    ? 'Paddle International'
                                    : o.gateway === 'razorpay'
                                      ? 'Razorpay India'
                                      : o.localProvider}
                                </p>
                                <p className="font-mono text-slate-500">
                                  {o.transactionId ||
                                    o.paddleTransactionId ||
                                    o.razorpayPaymentId ||
                                    o.razorpayOrderId ||
                                    'N/A'}
                                </p>
                              </td>
                              <td className="px-5 py-3 tabular-nums whitespace-nowrap">
                                <p className="font-semibold text-slate-900">${o.amountUsd}</p>
                                <p className="text-slate-500">
                                  PKR {o.amountPkr.toLocaleString()}
                                </p>
                              </td>
                              <td className="px-5 py-3 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    o.status === 'Verified'
                                      ? 'text-emerald-700'
                                      : o.status === 'Pending Verification'
                                        ? 'text-amber-700'
                                        : o.status === 'Rejected'
                                          ? 'text-red-700'
                                          : 'text-slate-600'
                                  }`}
                                >
                                  {o.status}
                                </span>
                                {o.adminNote && (
                                  <p className="text-[11px] text-slate-500 max-w-[200px] truncate">
                                    {o.adminNote}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap">
                                {o.status === 'Pending Verification' && adminPaymentEmail ? (
                                  <a
                                    href={buildAdminVerificationMailto({
                                      adminEmail: adminPaymentEmail,
                                      organizationName: o.organizationName,
                                      orderRef: o.orderRef,
                                      packageTier: o.packageTier,
                                      amountPkr: o.amountPkr,
                                      amountUsd: o.amountUsd,
                                      provider: o.localProvider,
                                      transactionId: o.transactionId,
                                      senderName: o.senderName,
                                      senderAccount: o.senderAccount,
                                    })}
                                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-semibold text-blue-800 hover:bg-blue-100"
                                  >
                                    <Mail className="h-3 w-3" />
                                    <span>Email Admin</span>
                                  </a>
                                ) : (
                                  <span className="font-mono text-slate-400 tabular-nums">
                                    {formatDateShort(o.createdAt)}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {isOrgAdmin && walletRequests.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="border-b border-slate-200 px-6 py-4">
                    <h3 className="text-base font-bold text-slate-950">
                      Custom Wallet Permission Requests
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {walletRequests.map((wr) => (
                      <div
                        key={wr._id}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-950">
                              {wr.requestedWalletName}
                            </span>
                            <span
                              className={`font-semibold ${
                                wr.status === 'Allowed'
                                  ? 'text-emerald-700'
                                  : wr.status === 'Pending'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {wr.status}
                            </span>
                          </div>
                          {wr.userMessage && <p className="text-slate-600">{wr.userMessage}</p>}
                          {wr.status === 'Allowed' && (
                            <p className="font-mono text-slate-800">
                              {wr.adminAccountTitle} · {wr.adminAccountNumber}
                              {wr.adminBankName ? ` (${wr.adminBankName})` : ''}
                            </p>
                          )}
                          {wr.adminNote && (
                            <p className="text-slate-500">Admin Note: {wr.adminNote}</p>
                          )}
                        </div>
                        {wr.status === 'Allowed' && wr.qrDataUrl && (
                          <div className="flex items-center gap-3 shrink-0">
                            <img
                              src={wr.qrDataUrl}
                              alt={`${wr.requestedWalletName} QR`}
                              className="h-16 w-16 rounded-lg border border-slate-200 p-1 object-contain bg-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenCheckout(
                                  (wr.packageTier as PackageTierId) || 'Growth 100'
                                )
                              }
                              className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                            >
                              Pay with QR
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {section === 'team' && isOrgAdmin && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateOperator}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-950">Add Certificate Operator</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={opName}
                    onChange={(e) => setOpName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="email"
                    required
                    value={opEmail}
                    onChange={(e) => setOpEmail(e.target.value)}
                    placeholder="operator@institution.edu"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    required
                    value={opPassword}
                    onChange={(e) => setOpPassword(e.target.value)}
                    placeholder="Temp Password (8+ chars)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                {opError && <p className="text-xs font-medium text-red-700">{opError}</p>}
                {opSuccess && <p className="text-xs font-medium text-emerald-700">{opSuccess}</p>}
                <button
                  type="submit"
                  className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Create Operator Seat
                </button>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-6 py-4">
                  <h3 className="text-sm font-bold text-slate-950">Organization Members</h3>
                </div>
                <div className="divide-y divide-slate-100">
                  {operators.map((op) => (
                    <div
                      key={op._id}
                      className="flex items-center justify-between gap-4 px-6 py-3.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{op.fullName}</p>
                        <p className="text-slate-500">
                          {op.email} · {op.role}
                        </p>
                      </div>
                      {op.role !== 'Organization Administrator' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleOperator(op)}
                          className={`rounded-lg border px-3 py-1.5 font-semibold ${
                            op.isActive
                              ? 'border-red-200 text-red-700 hover:bg-red-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {op.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'disputes' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-6 py-4">
                  <h2 className="text-base font-bold text-slate-950">
                    Suspected-Error Reports ({disputes.length})
                  </h2>
                </div>
                {disputes.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">No disputes filed against your records.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {disputes.map((d) => (
                      <div key={d._id} className="p-5 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {d.certificateId} · {d.category}
                          </span>
                          <span className="font-semibold text-slate-700">{d.status}</span>
                        </div>
                        <p className="text-slate-700">{d.details}</p>
                        <p className="text-slate-500">
                          Reported by {d.reporterName} ({d.reporterEmail})
                        </p>
                        {isOrgAdmin && d.status !== 'Resolved' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => void handleResolveDispute(d._id, 'Resolved')}
                              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
                            >
                              Mark Resolved
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolveDispute(d._id, 'Dismissed')}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-6 py-4">
                  <h2 className="text-base font-bold text-slate-950">
                    Transactional Email Delivery Log
                  </h2>
                </div>
                {notifications.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">No email notifications recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {notifications.map((n) => (
                      <div
                        key={n._id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-6 py-3.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{n.subject}</p>
                          <p className="text-slate-500">
                            To: {n.recipientEmail} · {n.template}
                          </p>
                        </div>
                        <span className="font-medium text-slate-700">{n.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'settings' && isOrgAdmin && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveProfile}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-950">Organization Profile</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Official Website
                    </label>
                    <input
                      type="text"
                      value={profileForm.website}
                      onChange={(e) => setProfileForm({ ...profileForm, website: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Country
                    </label>
                    <input
                      type="text"
                      value={profileForm.country}
                      onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    value={profileForm.contactEmail}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, contactEmail: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Public Institution Description
                  </label>
                  <textarea
                    rows={3}
                    value={profileForm.description}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, description: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                {profileErr && <p className="text-xs font-medium text-red-700">{profileErr}</p>}
                {profileMsg && <p className="text-xs font-medium text-emerald-700">{profileMsg}</p>}
                <button
                  type="submit"
                  className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Save Profile Changes
                </button>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Key className="h-4 w-4 text-blue-700" />
                  <h3 className="text-sm font-bold text-slate-950">Partner LMS / REST API Key</h3>
                </div>
                <p className="text-xs text-slate-600">
                  Available on Scale 500 and Enterprise Unlimited tiers. Current prefix:{' '}
                  <span className="font-mono">{org?.partnerApiKeyPrefix || 'Not generated'}</span>
                </p>
                {generatedApiKey && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 font-mono text-xs text-emerald-900 break-all">
                    Save this key now (shown once): {generatedApiKey}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleRotateApiKey()}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Generate / Rotate API Key
                </button>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900">
                    REST API Endpoints (Header: <code className="font-mono">X-API-Key: cs_live_...</code>)
                  </p>
                  <div className="space-y-1 font-mono text-[11px] text-slate-700">
                    <p>POST /api/partner/certificates - Issue certificate &amp; get QR data URL</p>
                    <p>GET /api/partner/certificates - List organization certificates</p>
                    <p>GET /api/partner/certificates/:id - Fetch single credential &amp; QR</p>
                    <p>POST /api/partner/certificates/:id/revoke - Revoke a credential</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ISSUE CERTIFICATE MODAL */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-950">Issue New Certificate</h3>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleIssueCertificate} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Holder Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={issueForm.holderName}
                    onChange={(e) => setIssueForm({ ...issueForm, holderName: e.target.value })}
                    placeholder="Ayesha Siddiqui"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Holder Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={issueForm.holderEmail}
                    onChange={(e) => setIssueForm({ ...issueForm, holderEmail: e.target.value })}
                    placeholder="holder@example.org"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Credential Title *
                </label>
                <input
                  type="text"
                  required
                  value={issueForm.title}
                  onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })}
                  placeholder="Executive Diploma in Cloud Architecture"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Credential Type
                  </label>
                  <select
                    value={issueForm.type}
                    onChange={(e) => setIssueForm({ ...issueForm, type: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Professional Certification">Professional Certification</option>
                    <option value="Course Completion">Course Completion</option>
                    <option value="Academic Degree">Academic Degree</option>
                    <option value="Compliance Audit">Compliance Audit</option>
                    <option value="Workshop">Workshop</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Custom Certificate ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={issueForm.certificateId}
                    onChange={(e) => setIssueForm({ ...issueForm, certificateId: e.target.value })}
                    placeholder="Auto-generated if blank"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Issue Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={issueForm.issueDate}
                    onChange={(e) => setIssueForm({ ...issueForm, issueDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Completion Date
                  </label>
                  <input
                    type="date"
                    value={issueForm.completionDate}
                    onChange={(e) =>
                      setIssueForm({ ...issueForm, completionDate: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={issueForm.expiryDate}
                    onChange={(e) => setIssueForm({ ...issueForm, expiryDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description / Honors
                </label>
                <textarea
                  rows={2}
                  value={issueForm.description}
                  onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
                  placeholder="Optional cohort honors or credit hours"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              {issueError && <p className="text-xs font-medium text-red-700">{issueError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuing}
                  className="rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {issuing ? 'Issuing...' : 'Issue & Generate QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CORRECTION MODAL (FR-34, FR-35, FR-38, AT-12) */}
      {correctCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">Audited Record Correction</h3>
                <p className="text-xs font-mono text-slate-500">
                  {correctCert.certificateId} (ID & QR token immutable)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCorrectCert(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitCorrection} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Holder Name
                </label>
                <input
                  type="text"
                  required
                  value={correctionForm.holderName}
                  onChange={(e) =>
                    setCorrectionForm({ ...correctionForm, holderName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Credential Title
                </label>
                <input
                  type="text"
                  required
                  value={correctionForm.title}
                  onChange={(e) => setCorrectionForm({ ...correctionForm, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mandatory Correction Reason (Saved to AuditLog) *
                </label>
                <input
                  type="text"
                  required
                  value={correctionForm.correctionReason}
                  onChange={(e) =>
                    setCorrectionForm({ ...correctionForm, correctionReason: e.target.value })
                  }
                  placeholder="Spelling fix requested by registrar..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              {correctionError && (
                <p className="text-xs font-medium text-red-700">{correctionError}</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrectCert(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={correcting}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {correcting ? 'Saving...' : 'Apply Audited Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REVOCATION CONFIRMATION MODAL (FR-39) */}
      {revokeCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2 text-red-700">
                <AlertCircle className="h-5 w-5" />
                <h3 className="text-base font-bold">Confirm Certificate Revocation</h3>
              </div>
              <button
                type="button"
                onClick={() => setRevokeCert(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitRevoke} className="p-6 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Revoking <strong className="font-mono">{revokeCert.certificateId}</strong> (
                {revokeCert.holderName}) immediately changes all public verification lookups to{' '}
                <strong className="text-red-700">Revoked</strong>. This action is permanently logged.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Public Revocation Reason *
                </label>
                <textarea
                  rows={3}
                  required
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Explain why this credential is being revoked..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              {revokeError && <p className="text-xs font-medium text-red-700">{revokeError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRevokeCert(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revoking}
                  className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  {revoking ? 'Revoking...' : 'Confirm Revocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {qrCert && <QrLabelModal certificate={qrCert} onClose={() => setQrCert(null)} />}
      {checkoutTier && org && (
        <CheckoutModal
          initialTierId={checkoutTier}
          packages={allPackages}
          organization={org}
          onClose={() => setCheckoutTier(null)}
          onOrganizationUpdated={(updated) => {
            setOrg(updated);
            onOrganizationUpdated(updated);
            setBillingMessage(
              updated.isUnlimited
                ? 'Enterprise Unlimited issuance is now active.'
                : `Credits updated (${Math.max(
                    0,
                    updated.certificateQuota - updated.certificatesUsed
                  ).toLocaleString()} remaining).`
            );
            void loadOverview();
            void loadBillingData();
          }}
          onOrderSubmitted={(order) => {
            if (order.status === 'Pending Verification') {
              setBillingMessage(
                `Payment ${order.orderRef} submitted for admin verification. Credits will unlock once verified.`
              );
            }
            void loadBillingData();
          }}
        />
      )}
    </div>
  );
}
