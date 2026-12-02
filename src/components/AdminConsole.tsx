import {
  Building2,
  CheckCircle2,
  FileSearch,
  Flag,
  Mail,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest, formatDateTimeShort } from '../lib/api';
import type {
  AuditLogEntry,
  AuthUser,
  DisputeReport,
  NotificationLogEntry,
  Organization,
} from '../types';

type AdminTab = 'organizations' | 'audit' | 'disputes' | 'notifications';

interface AdminConsoleProps {
  user: AuthUser;
}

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

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [orgStatusFilter, setOrgStatusFilter] = useState('All');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditAction, setAuditAction] = useState('All');
  const [disputes, setDisputes] = useState<DisputeReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);

  const [statusModalOrg, setStatusModalOrg] = useState<{
    org: Organization;
    targetStatus: 'Rejected' | 'Suspended';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusErr, setStatusErr] = useState('');

  const loadAdminOverview = useCallback(async () => {
    const res = await apiRequest<{ stats: typeof stats }>('/admin/overview');
    setStats(res.stats);
  }, []);

  const loadOrganizations = useCallback(async () => {
    const params = orgStatusFilter !== 'All' ? `?status=${encodeURIComponent(orgStatusFilter)}` : '';
    const res = await apiRequest<{ organizations: Organization[] }>(
      `/admin/organizations${params}`
    );
    setOrgs(res.organizations);
  }, [orgStatusFilter]);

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
  }, [tab, loadOrganizations, loadAuditLogs]);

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

  const handleUpdateDispute = async (id: string, status: DisputeReport['status']) => {
    await apiRequest(`/admin/disputes/${id}`, {
      method: 'PATCH',
      body: { status, resolutionNote: `Reviewed by ${user.email}` },
    });
    const res = await apiRequest<{ disputes: DisputeReport[] }>('/admin/disputes');
    setDisputes(res.disputes);
    await loadAdminOverview();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold tracking-wide text-blue-700">
          System Administrator Governance Console
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-950">
          Registry Approval, Audit Logs & Dispute Triage
        </h1>
        <p className="mt-1 text-xs text-slate-600">Signed in as {user.email}</p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pending Queue</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{stats.pendingOrgs}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Approved Orgs</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.approvedOrgs}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Suspended</p>
          <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">{stats.suspendedOrgs}</p>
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
            ['organizations', 'Organizations Queue', Building2],
            ['audit', 'Audit Log Viewer', FileSearch],
            ['disputes', 'Disputes Triage', Flag],
            ['notifications', 'Email Dispatch Log', Mail],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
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
                  <th className="px-5 py-3">Tier & Quota</th>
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
                        {o.certificatesUsed} / {o.certificateQuota} used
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
              <option value="PACKAGE_UPGRADED">PACKAGE_UPGRADED</option>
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

      {/* REJECT / SUSPEND REASON MODAL */}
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
    </div>
  );
}
