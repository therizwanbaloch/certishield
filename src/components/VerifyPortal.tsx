import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Fingerprint,
  Flag,
  Lock,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  apiRequest,
  ApiError,
  formatDateShort,
  formatDateTimeShort,
  validateEmailClient,
} from '../lib/api';
import type {
  Organization,
  PackageTierId,
  VerificationResult,
} from '../types';
import { PackagesView } from './PackagesView';
import { QrLabelModal } from './QrLabelModal';

interface VerifyPortalProps {
  currentOrg: Organization | null;
  isOrgAdmin: boolean;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onSelectTierForRegistration: (tier: PackageTierId) => void;
  onUpgradeOrgTier: (tier: PackageTierId) => Promise<void>;
}

export function VerifyPortal({
  currentOrg,
  isOrgAdmin,
  onOpenAuth,
  onSelectTierForRegistration,
  onUpgradeOrgTier,
}: VerifyPortalProps) {
  const [queryInput, setQueryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [registryCounts, setRegistryCounts] = useState<{
    organizations: number;
    certificates: number;
    verifications: number;
  } | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [sealImgFailed, setSealImgFailed] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  // Dispute form state
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeName, setDisputeName] = useState('');
  const [disputeEmail, setDisputeEmail] = useState('');
  const [disputeCategory, setDisputeCategory] = useState('Incorrect Holder Name');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [disputeError, setDisputeError] = useState('');
  const [disputeSuccess, setDisputeSuccess] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const runVerification = async (rawValue: string, mode: 'auto' | 'token' | 'id' = 'auto') => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setErrorMessage('Enter a Certificate ID or paste a verification token.');
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setDisputeSuccess('');
    setShowDisputeForm(false);

    try {
      const param =
        mode === 'token'
          ? `token=${encodeURIComponent(trimmed)}`
          : mode === 'id'
            ? `id=${encodeURIComponent(trimmed)}`
            : `query=${encodeURIComponent(trimmed)}`;

      const data = await apiRequest<VerificationResult>(`/verify?${param}`);
      setResult(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        try {
          const res = await fetch(
            `/api/verify?${mode === 'token' ? 'token' : mode === 'id' ? 'id' : 'query'}=${encodeURIComponent(trimmed)}`
          );
          const payload = (await res.json()) as VerificationResult;
          setResult(payload);
        } catch {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Verification request failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest<{
      counts: { organizations: number; certificates: number; verifications: number };
    }>('/health')
      .then((res) => {
        if (res.counts) setRegistryCounts(res.counts);
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token');
    const idParam = params.get('id');
    if (tokenParam) {
      setQueryInput(tokenParam);
      void runVerification(tokenParam, 'token');
    } else if (idParam) {
      setQueryInput(idParam);
      void runVerification(idParam, 'id');
    }
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runVerification(queryInput, 'auto');
  };

  const handleDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setDisputeError('');
    setDisputeSuccess('');

    const emailCheck = validateEmailClient(disputeEmail);
    if (!emailCheck.valid) {
      setDisputeError(emailCheck.error || 'Invalid email address.');
      return;
    }
    if (disputeName.trim().length < 2) {
      setDisputeError('Enter your name.');
      return;
    }
    if (disputeDetails.trim().length < 10) {
      setDisputeError('Describe the discrepancy in at least 10 characters.');
      return;
    }

    setSubmittingDispute(true);
    try {
      const certId = result?.certificate?.certificateId || queryInput.trim().toUpperCase();
      const res = await apiRequest<{ message: string }>('/disputes', {
        method: 'POST',
        body: {
          certificateId: certId || 'UNKNOWN',
          reporterName: disputeName.trim(),
          reporterEmail: emailCheck.normalized,
          category: disputeCategory,
          details: disputeDetails.trim(),
        },
      });
      setDisputeSuccess(res.message);
      setDisputeDetails('');
    } catch (err) {
      setDisputeError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  return (
    <div className="space-y-16 pb-16">
      {/* SECTION 1: AUTHORITATIVE HERO & LIVE CREDENTIAL VERIFIER */}
      <section id="verify-section" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                Independent Institutional Credential Registry
              </p>
              <h1 className="mt-3 text-3xl sm:text-5xl font-bold tracking-tight text-slate-950 [text-wrap:balance] leading-[1.12]">
                Verify academic and professional credentials against the authoritative record.
              </h1>
              <p className="mt-4 max-w-2xl text-base text-slate-600 leading-relaxed">
                Confirm live issuance status, inspect cryptographic record fingerprints side by side
                with presented documents, and detect revoked credentials in seconds—without creating
                an account.
              </p>

              <form onSubmit={handleSubmit} className="mt-7 space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={queryInput}
                      onChange={(e) => setQueryInput(e.target.value)}
                      placeholder="Enter Certificate ID (e.g., CS-2026-A1B2C3) or QR verification token"
                      aria-label="Certificate ID or QR verification token"
                      className="w-full rounded-xl border border-slate-300 bg-white py-3.5 pl-10 pr-4 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{loading ? 'Verifying...' : 'Verify Credential'}</span>
                  </button>
                </div>
                {errorMessage && (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {errorMessage}
                  </p>
                )}
              </form>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-5 text-xs text-slate-600">
                <div>
                  <p className="font-semibold text-slate-900">Direct Authority Source</p>
                  <p className="mt-0.5 leading-relaxed">
                    Lookups query the issuer&apos;s canonical registry entry directly.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">SHA-256 Digest Match</p>
                  <p className="mt-0.5 leading-relaxed">
                    Compare holder, title, and date hash against the document.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">Real-Time Revocation</p>
                  <p className="mt-0.5 leading-relaxed">
                    Revoked credentials reflect status changes immediately.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-slate-100 text-xs text-slate-500">
              <span>Issuing university, training institute, or licensing body?</span>
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="font-semibold text-slate-700 hover:text-slate-950 whitespace-nowrap"
                >
                  Issuer Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  <span>Register Organization</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 min-h-[320px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/certishield_hero_vault_1796212978030.jpg"
                  alt="CertiShield institutional verification archive hall"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-slate-900 p-8 text-slate-200">
                  <ShieldCheck className="h-16 w-16 text-blue-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-7 text-white space-y-2">
                <p className="text-xs font-semibold tracking-wide text-blue-200">
                  Zero-Trust Document Comparison
                </p>
                <p className="text-sm leading-relaxed text-slate-100">
                  Printed and PDF certificates can be altered offline. Scanning a QR code or
                  checking the Certificate ID here retrieves the immutable issuing authority record
                  in real time.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Live Registry Ledger Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="sm:border-r sm:border-slate-100 sm:pr-4">
            <p className="text-xs font-medium text-slate-500">Registered Institutions</p>
            <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
              {registryCounts ? registryCounts.organizations.toLocaleString() : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Accredited issuing organizations</p>
          </div>
          <div className="sm:border-r sm:border-slate-100 sm:px-4">
            <p className="text-xs font-medium text-slate-500">Issued Credentials</p>
            <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
              {registryCounts ? registryCounts.certificates.toLocaleString() : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">SHA-256 fingerprinted records</p>
          </div>
          <div className="sm:pl-4">
            <p className="text-xs font-medium text-slate-500">Public Lookups Logged</p>
            <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
              {registryCounts ? registryCounts.verifications.toLocaleString() : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Real-time status verifications</p>
          </div>
        </div>
      </section>

      {/* LIVE VERIFICATION RESULT PANEL */}
      {result && (
        <section aria-live="polite" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b px-6 py-5 ${
                result.resultStatus === 'Valid'
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : result.resultStatus === 'Expired'
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-red-200 bg-red-50/70'
              }`}
            >
              <div className="flex items-start gap-3.5">
                {result.resultStatus === 'Valid' ? (
                  <CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-700 shrink-0" />
                ) : result.resultStatus === 'Expired' ? (
                  <Clock className="mt-0.5 h-6 w-6 text-amber-700 shrink-0" />
                ) : result.resultStatus === 'Revoked' ? (
                  <Ban className="mt-0.5 h-6 w-6 text-red-700 shrink-0" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-6 w-6 text-red-700 shrink-0" />
                )}
                <div>
                  <h2 className="text-lg font-bold text-slate-950">
                    Verification Status: {result.resultStatus}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>Server checked {formatDateTimeShort(result.serverVerifiedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Response {result.responseTimeMs} ms</span>
                    {result.lookupMethod && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Method: {result.lookupMethod === 'qr_token' ? 'QR Token' : 'Manual ID'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {result.found && result.certificate && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR & Print Label</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDisputeForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Report Discrepancy</span>
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 leading-relaxed">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-900">
                    Tamper-Detection Verification Guidance:{' '}
                  </span>
                  <span>{result.tamperNotice}</span>
                </div>
              </div>

              {!result.found || !result.certificate ? (
                <div className="space-y-4">
                  <p className="text-sm text-slate-700">{result.message}</p>
                  <button
                    type="button"
                    onClick={() => setShowDisputeForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Report Suspected Forgery</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Certificate Holder</p>
                      <p className="mt-1 text-xl font-bold text-slate-950">
                        {result.certificate.holderName}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">Credential Title</p>
                      <p className="mt-1 text-base font-semibold text-slate-900">
                        {result.certificate.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{result.certificate.type}</p>
                    </div>
                    {result.certificate.description && (
                      <div>
                        <p className="text-xs font-medium text-slate-500">Scope & Achievement</p>
                        <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                          {result.certificate.description}
                        </p>
                      </div>
                    )}
                    {result.resultStatus === 'Revoked' && (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                        <p className="text-xs font-semibold text-red-900">Revocation Notice</p>
                        <p className="mt-1 text-sm text-red-800">
                          {result.certificate.revocationReason || 'Revoked by issuing authority.'}
                        </p>
                        {result.certificate.revokedAt && (
                          <p className="mt-1 text-xs text-red-700 tabular-nums">
                            Revoked on {formatDateTimeShort(result.certificate.revokedAt)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 border-t md:border-t-0 md:border-l border-slate-100 pt-5 md:pt-0 md:pl-10">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Issuing Institution</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {result.certificate.organizationName}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{result.certificate.organizationDomain}</span>
                        {result.certificate.organizationCountry && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{result.certificate.organizationCountry}</span>
                          </>
                        )}
                        {result.certificate.organizationWebsite && (
                          <a
                            href={result.certificate.organizationWebsite}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                          >
                            <span>Website</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Certificate ID</p>
                        <p className="mt-1 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {result.certificate.certificateId}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500">Issue Date</p>
                        <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
                          {formatDateShort(result.certificate.issueDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500">Completion Date</p>
                        <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
                          {formatDateShort(result.certificate.completionDate)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500">Expiration Date</p>
                        <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
                          {result.certificate.expiryDate
                            ? formatDateShort(result.certificate.expiryDate)
                            : 'No Expiration'}
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        SHA-256 Record Fingerprint
                      </p>
                      <p className="mt-1 break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
                        {result.certificate.documentHash}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {showDisputeForm && (
                <form
                  onSubmit={handleDisputeSubmit}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Report Suspected Record Error or Forgery
                    </h3>
                    <p className="text-xs text-slate-600">
                      Submitted directly to the issuing registrar and compliance review queue.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        value={disputeName}
                        onChange={(e) => setDisputeName(e.target.value)}
                        placeholder="Full name"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Your Email
                      </label>
                      <input
                        type="email"
                        required
                        value={disputeEmail}
                        onChange={(e) => setDisputeEmail(e.target.value)}
                        placeholder="verifier@company.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Discrepancy Category
                      </label>
                      <select
                        value={disputeCategory}
                        onChange={(e) => setDisputeCategory(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="Incorrect Holder Name">Incorrect Holder Name</option>
                        <option value="Wrong Date / Credential">Wrong Date / Credential</option>
                        <option value="Suspected Forgery">Suspected Forgery</option>
                        <option value="Unauthorized Issuer">Unauthorized Issuer</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Observed Discrepancy Details
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={disputeDetails}
                      onChange={(e) => setDisputeDetails(e.target.value)}
                      placeholder="Describe how the presented certificate differs from the registry record..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </div>

                  {disputeError && (
                    <p className="text-xs font-medium text-red-700">{disputeError}</p>
                  )}
                  {disputeSuccess && (
                    <p className="text-xs font-medium text-emerald-700">{disputeSuccess}</p>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDisputeForm(false)}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingDispute}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {submittingDispute ? 'Submitting...' : 'Submit Report'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: HIGH-CONTRAST INSTITUTIONAL TRUST & PROTOCOL SPECIMEN */}
      <section className="bg-[#0B1220] text-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-wide text-blue-300">
                  Institutional Verification Protocol
                </p>
                <h2 className="mt-2 text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance] leading-tight">
                  Designed so employers, universities, and regulators never take a PDF on faith.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                  CertiShield separates the printed or exported certificate from the canonical
                  authority record. Every verification checks live status, issuer authenticity, and
                  cryptographic payload integrity in one query.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Accredited Issuer Gate</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Institutions undergo domain and registry approval before minting live
                      certificates under their official authority.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Fingerprint className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">SHA-256 Digest Binding</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Holder name, title, issuing body, and issue date generate a verifiable SHA-256
                      fingerprint exposed on every lookup.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Ban className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Instant Revocation Sync</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      When a credential is revoked, every QR link and ID check reflects the
                      revocation status and reason immediately.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Lock className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Immutable Audit History</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Certificate IDs and public tokens remain locked forever. Permitted edits log a
                      mandatory reason and full revision trail.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Structural Specimen Diagram (No fake names or mock credentials) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-700/80 bg-slate-900/90 p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-blue-300">
                      Canonical Verification Schema
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-white">
                      Authoritative Response Blueprint
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                </div>

                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-400">Verification Outcome</span>
                    <span className="font-mono font-semibold text-emerald-300">
                      Valid · Revoked · Expired
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-400">Certificate Identifier</span>
                    <span className="font-mono text-slate-200">CS-YYYY-ORGXXXXXX</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-400">Holder & Credential</span>
                    <span className="font-mono text-slate-200">Canonical Legal Name & Title</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                    <span className="text-slate-400">Issuing Authority</span>
                    <span className="font-mono text-slate-200">Approved Org + Verified Domain</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block mb-1.5">
                      Cryptographic Integrity Digest
                    </span>
                    <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-[11px] text-blue-200">
                      SHA256(id + issuer + holder + title + issueDate)
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-400 pt-1">
                  Structural format preview. Every live verification query resolves against active
                  registry records in real time.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: FOUR-STEP VERIFICATION LIFECYCLE */}
      <section id="architecture-section" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
          <div className="lg:col-span-4">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 aspect-square max-w-[280px] mx-auto flex items-center justify-center">
              {!sealImgFailed ? (
                <img
                  src="/src/assets/images/certishield_seal_emblem_1796212978962.jpg"
                  alt="CertiShield cryptographic verification seal"
                  referrerPolicy="no-referrer"
                  onError={() => setSealImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ShieldCheck className="h-16 w-16 text-blue-700" />
              )}
            </div>
          </div>
          <div className="lg:col-span-8 space-y-6">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                End-to-End Accountability
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-950 [text-wrap:balance]">
                From accredited issuance to instant third-party verification
              </h2>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed max-w-2xl">
                A structured four-stage lifecycle protects credential holders, employers, and
                issuing institutions against forgery and stale records.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
              <div>
                <p className="text-sm font-semibold text-slate-900">01. Institution Onboarding</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Organizations verify their official email ownership and undergo administrative
                  review before receiving issuance privileges.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">02. Fingerprinted Issuance</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Authorized registrars and operators issue credentials with unique IDs, secure QR
                  tokens, and deterministic SHA-256 digests.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">03. Frictionless Inspection</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Employers scan the printed QR code or enter the Certificate ID to inspect the
                  authoritative record—no login or fee required.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">04. Discrepancy & Revocation</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Suspected forgeries can be flagged directly from any lookup result, and revoked
                  credentials update publicly in real time.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: PACKAGES & QUOTA TIERS (EMBEDDED ON PUBLIC PAGE) */}
      <section id="packages-section" className="border-t border-slate-200 bg-white py-4">
        <PackagesView
          currentOrg={currentOrg}
          isOrgAdmin={isOrgAdmin}
          onSelectTierForRegistration={onSelectTierForRegistration}
          onUpgradeOrgTier={onUpgradeOrgTier}
        />
      </section>

      {/* SECTION 5: VERIFICATION STANDARDS & INSTITUTIONAL CTA */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Institutional Onboarding
            </p>
            <h2 className="text-2xl font-bold text-slate-950 [text-wrap:balance]">
              Ready to issue tamper-evident credentials for your institution?
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Start on the free Starter 50 trial tier or select a scaling package, register your
              institution, and submit your organization for review in minutes.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <span>Register Organization</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                Organization Sign In
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-100 border-t lg:border-t-0 lg:border-l border-slate-100 pt-6 lg:pt-0 lg:pl-8">
            <div className="pb-4">
              <h3 className="text-sm font-semibold text-slate-900">
                How does QR verification prevent altered PDF certificates?
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Each QR code points to a unique server verification token. Verifiers see the
                authoritative holder name, title, issue date, and SHA-256 fingerprint directly from
                the registry alongside comparison guidance.
              </p>
            </div>
            <div className="py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Can organizations invite multiple issuing staff?
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Yes. Organization Administrators can provision and deactivate Certificate Operator
                seats scoped strictly to their own institution, bounded by their chosen quota tier.
              </p>
            </div>
            <div className="pt-4">
              <h3 className="text-sm font-semibold text-slate-900">
                What happens if an employer spots a discrepancy?
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Every verification result includes an inline Report Discrepancy form that routes
                suspected errors or forgeries straight to the issuing registrar for review.
              </p>
            </div>
          </div>
        </div>
      </section>

      {showQrModal && result?.certificate && (
        <QrLabelModal
          certificate={{
            certificateId: result.certificate.certificateId,
            holderName: result.certificate.holderName,
            title: result.certificate.title,
            organizationName: result.certificate.organizationName,
            issueDate: result.certificate.issueDate,
          }}
          onClose={() => setShowQrModal(false)}
        />
      )}
    </div>
  );
}
