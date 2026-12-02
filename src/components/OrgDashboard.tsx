import {
  AlertCircle,
  Ban,
  CheckCircle2,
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
  Upload,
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
} from '../types';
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
  const [stats, setStats] = useState({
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
  const [batchResult, setBatchResult] = useState<{
    createdCount: number;
    skippedCount: number;
    createdIds: string[];
    skipped: Array<{ row: number; reason: string }>;
  } | null>(null);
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

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (section === 'certificates') {
      void loadCertificates();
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
  }, [section, isOrgAdmin, loadCertificates]);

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

  const parseCsvRows = (text: string) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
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

  const handleSwitchTier = async (tierId: PackageTierId) => {
    await apiRequest('/org/subscription', {
      method: 'POST',
      body: { packageTier: tierId },
    });
    await loadOverview();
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
    { id: 'packages', label: 'Quota & Tier', icon: Upload },
    { id: 'team', label: 'Operators', icon: Users, adminOnly: true },
    { id: 'disputes', label: 'Disputes & Mail', icon: Mail },
    { id: 'settings', label: 'Settings & API', icon: Settings, adminOnly: true },
  ];

  const quotaPercent = org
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
                      Package Capacity: {org?.packageTier}
                    </h2>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {org?.certificatesUsed} issued · {stats.remainingQuota} remaining of{' '}
                      {org?.certificateQuota} certificates
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('packages')}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Manage Tier
                  </button>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-blue-700 transition-all"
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
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-950">Batch CSV Issuance</h2>
                  <p className="text-xs text-slate-600">
                    Upload or paste CSV rows with automatic duplicate checks and quota enforcement.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download CSV Template</span>
                </button>
              </div>

              {tier && !tier.batchCsv && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Batch CSV issuance is unlocked on <strong>Growth 100</strong> and higher tiers.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPackagesPage}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
                  >
                    View Upgrade Options
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Upload .csv file or paste rows below
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                  className="mb-3 block text-xs text-slate-600"
                />
                <textarea
                  rows={7}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="holderName,holderEmail,title,type,issueDate,completionDate,expiryDate,description"
                  className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-900"
                />
              </div>

              {batchError && <p className="text-xs font-medium text-red-700">{batchError}</p>}
              {batchResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-1">
                  <p className="font-semibold">
                    Created {batchResult.createdCount} certificate(s), skipped{' '}
                    {batchResult.skippedCount}.
                  </p>
                  {batchResult.createdIds.length > 0 && (
                    <p className="font-mono">IDs: {batchResult.createdIds.join(', ')}</p>
                  )}
                  {batchResult.skipped.map((s) => (
                    <p key={s.row} className="text-red-700">
                      Row {s.row}: {s.reason}
                    </p>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={batchSubmitting || org?.status !== 'Approved'}
                  onClick={() => void handleBatchSubmit()}
                  className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600"
                >
                  {batchSubmitting ? 'Processing Batch...' : 'Validate & Issue Batch'}
                </button>
              </div>
            </div>
          )}

          {section === 'packages' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-950">Quota Tier Management</h2>
                  <p className="text-xs text-slate-600">
                    Current tier: <strong>{org?.packageTier}</strong> ({org?.certificatesUsed}/
                    {org?.certificateQuota} used)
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
              {isOrgAdmin ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(
                    [
                      ['Starter 50', '50 certificates · Free'],
                      ['Growth 100', '100 certificates · $49/mo'],
                      ['Scale 500', '500 certificates · $149/mo'],
                      ['Enterprise 1000+', '5,000 certificates · $399/mo'],
                    ] as Array<[PackageTierId, string]>
                  ).map(([id, desc]) => {
                    const active = org?.packageTier === id;
                    return (
                      <div
                        key={id}
                        className={`rounded-xl border p-4 flex items-center justify-between gap-3 ${
                          active ? 'border-blue-700 bg-blue-50/40' : 'border-slate-200'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">{id}</p>
                          <p className="text-xs text-slate-600">{desc}</p>
                        </div>
                        <button
                          type="button"
                          disabled={active}
                          onClick={() => void handleSwitchTier(id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            active
                              ? 'bg-slate-200 text-slate-600'
                              : 'bg-blue-700 text-white hover:bg-blue-800'
                          }`}
                        >
                          {active ? 'Active' : 'Select'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Only Organization Administrators may upgrade subscription tiers.
                </p>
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

              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Key className="h-4 w-4 text-blue-700" />
                  <h3 className="text-sm font-bold text-slate-950">Partner LMS / REST API Key</h3>
                </div>
                <p className="text-xs text-slate-600">
                  Available on Scale 500 and Enterprise 1000+ tiers. Current prefix:{' '}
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
    </div>
  );
}
