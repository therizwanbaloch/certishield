import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Fingerprint,
  Flag,
  ImageUp,
  Lock,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  apiRequest,
  formatDateShort,
  formatDateTimeShort,
  validateEmailClient,
} from '../lib/api';
import { extractVerificationQuery } from '../lib/qrDecode';
import type {
  Organization,
  PackageTierId,
  VerificationResult,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { PackagesView } from './PackagesView';
import { QrLabelModal } from './QrLabelModal';
import { QrScannerModal } from './QrScannerModal';

interface VerifyPortalProps {
  currentOrg: Organization | null;
  isOrgAdmin: boolean;
  homeResetNonce?: number;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onSelectTierForRegistration: (tier: PackageTierId) => void;
  onOrganizationUpdated: (org: Organization) => void;
}

const HERO_EMBLEM_SRC = '/src/assets/images/certishield_seal_crest_1796314142420.jpg';
const CREDENTIAL_DESK_SRC = '/src/assets/images/hero_credential_desk_1796314141481.jpg';
const VERIFIER_SCAN_SRC = '/src/assets/images/verifier_scan_workflow_1796314141531.jpg';

export function VerifyPortal({
  currentOrg,
  isOrgAdmin,
  homeResetNonce = 0,
  onOpenAuth,
  onSelectTierForRegistration,
  onOrganizationUpdated,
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
  const [deskImgFailed, setDeskImgFailed] = useState(false);
  const [scanImgFailed, setScanImgFailed] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [scannerInitialMode, setScannerInitialMode] = useState<'camera' | 'upload'>('camera');
  const [copiedField, setCopiedField] = useState<'hash' | 'link' | null>(null);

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
      setErrorMessage('Enter a Certificate ID, scan a QR code, or paste a verification token.');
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
      if (typeof window !== 'undefined') {
        if (data.found && data.certificate) {
          const shareQuery = data.certificate.publicToken
            ? `/?token=${encodeURIComponent(data.certificate.publicToken)}`
            : `/?id=${encodeURIComponent(data.certificate.certificateId)}`;
          window.history.replaceState({}, '', shareQuery);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setResult(null);
      setErrorMessage(err instanceof Error ? err.message : 'Verification request failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (homeResetNonce > 0) {
      setResult(null);
      setErrorMessage('');
      setShowDisputeForm(false);
      setDisputeSuccess('');
      setQueryInput('');
      setShowScannerModal(false);
      setShowQrModal(false);
    }
  }, [homeResetNonce]);

  const openScanner = (initialMode: 'camera' | 'upload') => {
    setScannerInitialMode(initialMode);
    setShowScannerModal(true);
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
    const parsed = extractVerificationQuery(queryInput);
    void runVerification(parsed.value, parsed.mode);
  };

  const handleResetVerification = () => {
    setResult(null);
    setErrorMessage('');
    setShowDisputeForm(false);
    setDisputeSuccess('');
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname || '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyToClipboard = (value: string, field: 'hash' | 'link') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    }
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
    <div className="space-y-20 pb-20">
      {/* SECTION 1: TOP-OF-PAGE FORMAL VERIFICATION RESULT OR LOOKUP HERO */}
      {result ? (
        <section
          id="verify-section"
          aria-live="polite"
          className="border-b border-slate-200 bg-slate-50 pt-6 pb-12 sm:pt-8 sm:pb-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
            {/* Top Formal Verification Page Header Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <BrandLogo size="sm" showWordmark={false} />
                <div>
                  <p className="text-xs font-semibold tracking-wide text-blue-700">
                    CertiShield Verification Page
                  </p>
                  <h1 className="text-lg sm:text-xl font-bold text-slate-950">
                    Official Credential Verification Report
                  </h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openScanner('camera')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5 text-blue-700" />
                  <span>Scan Another QR</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetVerification}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Verify Another Credential</span>
                </button>
              </div>
            </div>

            {/* Primary Verification Card Right at Top of Viewport */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {/* Prominent Color-Coded Verdict Banner */}
              <div
                className={`flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b px-6 py-6 sm:px-8 ${
                  result.resultStatus === 'Valid'
                    ? 'border-emerald-300 bg-emerald-600 text-white'
                    : result.resultStatus === 'Expired'
                      ? 'border-amber-300 bg-amber-600 text-white'
                      : 'border-red-300 bg-red-700 text-white'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className="rounded-xl bg-white/15 p-2.5 shrink-0">
                    {result.resultStatus === 'Valid' ? (
                      <CheckCircle2 className="h-7 w-7 text-white" />
                    ) : result.resultStatus === 'Expired' ? (
                      <Clock className="h-7 w-7 text-white" />
                    ) : result.resultStatus === 'Revoked' ? (
                      <Ban className="h-7 w-7 text-white" />
                    ) : (
                      <ShieldAlert className="h-7 w-7 text-white" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/85">
                      Registry Status Check
                    </p>
                    <h2 className="mt-0.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      {result.resultStatus === 'Valid'
                        ? 'Certificate is Valid'
                        : result.resultStatus === 'Expired'
                          ? 'Certificate is Expired'
                          : result.resultStatus === 'Revoked'
                            ? 'Certificate is Revoked'
                            : 'Certificate Record Not Found'}
                    </h2>
                    <p className="mt-1 text-sm text-white/90">
                      {result.resultStatus === 'Valid'
                        ? 'Authentic credential confirmed against the issuing organization registry.'
                        : result.resultStatus === 'Expired'
                          ? 'This credential existed in the registry but has passed its official expiration date.'
                          : result.resultStatus === 'Revoked'
                            ? 'This credential has been officially revoked by the issuing authority.'
                            : 'No matching record was found in the CertiShield registry.'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/85 tabular-nums">
                      <span>Checked {formatDateTimeShort(result.serverVerifiedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Response {result.responseTimeMs} ms</span>
                      {result.lookupMethod && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Method:{' '}
                            {result.lookupMethod === 'qr_token' ? 'QR Token' : 'Certificate ID'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {result.found && result.certificate && (
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          result.certificate!.publicToken
                            ? `${window.location.origin}/?token=${encodeURIComponent(
                                result.certificate!.publicToken
                              )}`
                            : `${window.location.origin}/?id=${encodeURIComponent(
                                result.certificate!.certificateId
                              )}`,
                          'link'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 whitespace-nowrap"
                    >
                      {copiedField === 'link' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedField === 'link' ? 'Link Copied' : 'Copy Verify Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/30 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>QR & Print Label</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDisputeForm((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/30 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 whitespace-nowrap"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>Report Issue</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="p-6 sm:p-8 space-y-8">
                {!result.found || !result.certificate ? (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-700 leading-relaxed">{result.message}</p>
                    <div className="flex items-start gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600 leading-relaxed">
                      <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700 shrink-0" />
                      <span>{result.tamperNotice}</span>
                    </div>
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
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    {/* Credential Award & Holder Record */}
                    <div className="lg:col-span-7 space-y-6">
                      <div className="border-b border-slate-200 pb-6">
                        <p className="text-xs font-medium text-slate-500">
                          Recipient / Credential Holder
                        </p>
                        <h3 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
                          {result.certificate.holderName}
                        </h3>
                        <p className="mt-3 text-lg font-semibold text-slate-900">
                          {result.certificate.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{result.certificate.type}</span>
                          <span aria-hidden="true">·</span>
                          <span>Issued by {result.certificate.organizationName}</span>
                        </div>
                      </div>

                      {result.certificate.description && (
                        <div className="border-b border-slate-200 pb-6">
                          <p className="text-xs font-medium text-slate-500">
                            Credential Scope & Distinction
                          </p>
                          <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
                            {result.certificate.description}
                          </p>
                        </div>
                      )}

                      {result.resultStatus === 'Revoked' && (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-1">
                          <p className="text-xs font-semibold text-red-900">
                            Official Revocation Notice
                          </p>
                          <p className="text-sm text-red-800">
                            {result.certificate.revocationReason ||
                              'Revoked by issuing authority.'}
                          </p>
                          {result.certificate.revokedAt && (
                            <p className="text-xs text-red-700 tabular-nums">
                              Effective {formatDateTimeShort(result.certificate.revokedAt)}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex items-start gap-3 text-xs text-slate-600 leading-relaxed">
                        <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-700 shrink-0" />
                        <div>
                          <span className="font-semibold text-slate-900">
                            Document Comparison Rule:{' '}
                          </span>
                          <span>{result.tamperNotice}</span>
                        </div>
                      </div>
                    </div>

                    {/* Issuing Authority & Cryptographic Metadata Ledger */}
                    <div className="lg:col-span-5 space-y-5 border-t lg:border-t-0 lg:border-l border-slate-200 pt-6 lg:pt-0 lg:pl-8">
                      <div className="border-b border-slate-200 pb-4">
                        <p className="text-xs font-medium text-slate-500">Issuing Institution</p>
                        <p className="mt-1 text-base font-bold text-slate-950">
                          {result.certificate.organizationName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span className="font-mono">{result.certificate.organizationDomain}</span>
                          {result.certificate.organizationCountry && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{result.certificate.organizationCountry}</span>
                            </>
                          )}
                          {result.certificate.organizationWebsite && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={result.certificate.organizationWebsite}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                              >
                                <span>Official Website</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </>
                          )}
                        </div>
                      </div>

                      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm border-b border-slate-200 pb-5">
                        <div>
                          <dt className="text-xs font-medium text-slate-500">Certificate ID</dt>
                          <dd className="mt-1 font-mono text-xs font-semibold text-slate-950 tabular-nums">
                            {result.certificate.certificateId}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-slate-500">Issue Date</dt>
                          <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                            {formatDateShort(result.certificate.issueDate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-slate-500">Completion Date</dt>
                          <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                            {formatDateShort(result.certificate.completionDate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium text-slate-500">Expiration Date</dt>
                          <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                            {result.certificate.expiryDate
                              ? formatDateShort(result.certificate.expiryDate)
                              : 'No Expiration'}
                          </dd>
                        </div>
                      </dl>

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-slate-500">
                            SHA-256 Record Fingerprint
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(result.certificate!.documentHash, 'hash')
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                          >
                            {copiedField === 'hash' ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-700" />
                                <span className="text-emerald-700">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy Hash</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="mt-1.5 break-all rounded-lg bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700">
                          {result.certificate.documentHash}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {showDisputeForm && (
                  <form
                    onSubmit={handleDisputeSubmit}
                    className="border-t border-slate-200 pt-6 space-y-4"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950">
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
          </div>
        </section>
      ) : (
        <section
          id="verify-section"
          className="border-b border-slate-200 bg-white pt-10 pb-12 sm:pt-14 sm:pb-16"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              {/* Left Primary Verification Column */}
              <div className="lg:col-span-7 flex flex-col justify-between py-2">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-blue-700">
                    Credential Verification Platform
                  </p>
                  <h1 className="mt-3 text-3xl sm:text-5xl font-bold tracking-tight text-slate-950 [text-wrap:balance] leading-[1.1]">
                    Verify Credentials. Trust What Matters.
                  </h1>
                  <p className="mt-4 max-w-2xl text-base text-slate-600 leading-relaxed">
                    Verify academic certificates, professional qualifications, and training awards
                    directly against their issuing institution&apos;s digital records.
                  </p>
                  <p className="mt-2 max-w-2xl text-sm text-slate-600 leading-relaxed">
                    Scan a QR code or enter a Certificate ID to check a credential&apos;s
                    authenticity and current status. No account required.
                  </p>

                  <form onSubmit={handleSubmit} className="mt-7 space-y-3">
                    <label
                      htmlFor="verify-query-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Certificate ID or Verification Token
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="verify-query-input"
                          type="text"
                          value={queryInput}
                          onChange={(e) => setQueryInput(e.target.value)}
                          placeholder="Enter Certificate ID (e.g., CS-2026-A1B2C3)"
                          aria-label="Certificate ID or Verification Token"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-3.5 pl-10 pr-4 font-mono text-sm text-slate-950 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        <span>{loading ? 'Verifying...' : 'Verify Credential'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openScanner('camera')}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Camera className="h-4 w-4 text-blue-700" aria-hidden="true" />
                        <span>Scan QR</span>
                      </button>
                    </div>
                    {errorMessage && (
                      <p className="text-xs font-medium text-red-700" role="alert">
                        {errorMessage}
                      </p>
                    )}
                  </form>

                  {/* Verify Using a QR Code Strip */}
                  <div className="mt-8 border-t border-slate-200/80 pt-6 space-y-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-950">Verify Using a QR Code</h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Scan a printed QR code or upload an image to retrieve the credential&apos;s
                        verification record.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                      <button
                        type="button"
                        onClick={() => openScanner('camera')}
                        className="text-left rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
                      >
                        <p className="inline-flex items-center gap-1.5 font-semibold text-slate-950">
                          <Camera className="h-3.5 w-3.5 text-blue-700" />
                          <span>1. Scan QR Code</span>
                        </p>
                        <p className="mt-1 leading-relaxed text-slate-600">
                          Use your mobile camera or webcam to scan the QR code printed on a
                          certificate.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => openScanner('upload')}
                        className="text-left rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
                      >
                        <p className="inline-flex items-center gap-1.5 font-semibold text-slate-950">
                          <ImageUp className="h-3.5 w-3.5 text-blue-700" />
                          <span>2. Upload an Image</span>
                        </p>
                        <p className="mt-1 leading-relaxed text-slate-600">
                          Upload a certificate image or QR code screenshot to retrieve its
                          verification record.
                        </p>
                      </button>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                        <p className="inline-flex items-center gap-1.5 font-semibold text-slate-950">
                          <Search className="h-3.5 w-3.5 text-blue-700" />
                          <span>3. Enter Certificate ID</span>
                        </p>
                        <p className="mt-1 leading-relaxed text-slate-600">
                          Enter the Certificate ID manually to check the credential.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* For Institutions Bar */}
                <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200/80 pt-5 text-xs text-slate-600">
                  <div>
                    <p className="font-semibold tracking-wide text-blue-700 uppercase text-[11px]">
                      For Institutions
                    </p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      Issue and Manage Credentials with CertiShield
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Register your institution to issue digitally verifiable certificates and manage
                      them through a dedicated issuer portal.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register')}
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                    >
                      <span>Register Institution</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="font-semibold text-slate-800 hover:text-slate-950 whitespace-nowrap"
                    >
                      Issuer Sign In
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Bespoke Product Emblem Showcase */}
              <div className="lg:col-span-5 flex">
                <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#0A0F1C] text-white">
                  <div className="relative flex-1 min-h-[280px] flex items-center justify-center overflow-hidden bg-[#0A0F1C]">
                    {!heroImgFailed ? (
                      <img
                        src={HERO_EMBLEM_SRC}
                        alt="CertiShield metallic shield and verified credential emblem"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-slate-200">
                        <BrandLogo size="md" showWordmark={false} />
                        <span className="text-sm font-semibold text-slate-300">
                          CertiShield Credential Authority
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0A0F1C] to-transparent" />
                  </div>

                  <div className="border-t border-slate-800/80 bg-[#0A0F1C] px-6 py-5 space-y-1.5">
                    <p className="text-xs font-semibold tracking-wide text-blue-300">
                      Secure Credential Verification
                    </p>
                    <p className="text-sm leading-relaxed text-slate-300">
                      Every certificate issued through CertiShield receives a unique Certificate ID,
                      a QR verification token, and a SHA-256 record fingerprint linked to its
                      issuing institution.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Platform Overview Section */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-blue-700">
                    Platform Overview
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-950">
                    Secure Credential Verification
                  </h2>
                </div>
                <p className="max-w-2xl text-xs text-slate-600">
                  Every certificate issued through CertiShield receives a unique Certificate ID, a QR
                  verification token, and a SHA-256 record fingerprint linked to its issuing
                  institution.
                </p>
              </div>

              {registryCounts &&
              (registryCounts.organizations > 0 || registryCounts.certificates > 0) ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-slate-50/70">
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">Registered Institutions</p>
                    <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                      {registryCounts.organizations.toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">Verified issuing institutions</p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">Issued Credentials</p>
                    <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                      {registryCounts.certificates.toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Credential record integrity checks.
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">Public Lookups Logged</p>
                    <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                      {registryCounts.verifications.toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Free public credential verification.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-slate-50/70">
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">
                      Cryptographic Fingerprinting
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-950 font-mono">SHA-256</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Credential record integrity checks.
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">Live Verification</p>
                    <p className="mt-1 text-2xl font-bold text-slate-950">Real-Time</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Current credential status from the registry.
                    </p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs font-medium text-slate-500">Public Access</p>
                    <p className="mt-1 text-2xl font-bold text-slate-950">No Sign-In</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Free public credential verification.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: SECURITY & VERIFICATION + CREDENTIAL RECORD */}
      <section className="bg-[#0B1220] py-16 sm:py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Security & Verification Column */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div>
                <p className="text-xs font-semibold tracking-wide text-blue-300">
                  Security &amp; Verification
                </p>
                <h2 className="mt-2.5 text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance] leading-[1.15]">
                  Built for Reliable Credential Verification
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                  CertiShield maintains digital records of issued credentials, allowing third
                  parties to compare certificate details against the information provided by the
                  issuing institution.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 border-t border-slate-800 pt-7">
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Institution Verification</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Institutions complete official email-domain verification and administrative
                      approval before receiving permission to issue credentials.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Fingerprint className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">SHA-256 Fingerprinting</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      A SHA-256 fingerprint is generated using the credential&apos;s ID, issuing
                      institution, holder name, title, and issue date.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Ban className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Credential Status Management
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Institutions can update credential statuses, including revocation and expiry.
                      Changes are reflected in subsequent public verification checks.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Lock className="mt-0.5 h-5 w-5 text-blue-400 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Audit History</h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Credential issuance, corrections, and status changes are recorded to maintain an
                      accessible history of registry activity.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Credential Record Breakdown */}
            <div className="lg:col-span-6 flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950">
                {!deskImgFailed ? (
                  <img
                    src={CREDENTIAL_DESK_SRC}
                    alt="Official embossed certificate with verification QR code and institutional foil seal"
                    referrerPolicy="no-referrer"
                    onError={() => setDeskImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-8 text-slate-300">
                    <ShieldCheck className="h-12 w-12 text-blue-400" />
                  </div>
                )}
              </div>

              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <p className="text-xs font-semibold text-blue-300">Credential Record</p>
                    <p className="mt-0.5 text-sm font-semibold text-white">
                      What Does CertiShield Verify?
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Each public lookup retrieves the corresponding credential record from the
                      CertiShield registry.
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                </div>

                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Verified Information
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Credential Status</span>
                    <span className="font-mono font-semibold text-emerald-300">
                      Valid | Revoked | Expired
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Certificate ID</span>
                    <span className="font-mono text-slate-200">CS-YYYY-ORGXXXXXX</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Issuing Institution</span>
                    <span className="font-mono text-slate-200">Institution Name</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Certificate Holder</span>
                    <span className="font-mono text-slate-200">Registered Full Name</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Credential Title</span>
                    <span className="font-mono text-slate-200 text-right">
                      Degree, Certificate, Award, or License
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Issue Date</span>
                    <span className="font-mono text-slate-200">Official Issuance Date</span>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-slate-950/90 px-3.5 py-2.5 text-xs">
                  <span className="text-slate-400">SHA-256 Fingerprint</span>
                  <span className="font-mono text-blue-200">Credential Record Digest</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: FOR EMPLOYERS & UNIVERSITIES + HOW IT WORKS */}
      <section id="architecture-section" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="lg:col-span-5 relative min-h-[320px] bg-slate-900">
            {!scanImgFailed ? (
              <img
                src={VERIFIER_SCAN_SRC}
                alt="Employer scanning a printed diploma QR code to verify credential authenticity"
                referrerPolicy="no-referrer"
                onError={() => setScanImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center p-10 text-slate-200">
                <QrCode className="h-14 w-14 text-blue-400" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent p-6 text-white space-y-2.5">
              <p className="text-xs font-semibold text-blue-200">
                For Employers &amp; Universities
              </p>
              <h3 className="text-base font-bold text-white">
                Verify Credentials Before Making Decisions
              </h3>
              <p className="text-xs leading-relaxed text-slate-100">
                Employers, universities, and other organizations can verify certificates without
                creating an account. Scan the QR code or enter the Certificate ID to retrieve the
                issuing institution&apos;s registered credential details and current status. Compare
                the information with the presented document to identify discrepancies.
              </p>
              <button
                type="button"
                onClick={() => {
                  document.getElementById('verify-section')?.scrollIntoView({ behavior: 'smooth' });
                  document.getElementById('verify-query-input')?.focus();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <span>Verify a Credential</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center space-y-6">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-700">How It Works</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-950 [text-wrap:balance]">
                Four Steps to Credential Verification
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-slate-200/80 pt-6">
              <div>
                <p className="text-sm font-semibold text-slate-950">01. Institution Registration</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  An institution registers with CertiShield, verifies its official email domain, and
                  completes administrative approval.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-950">02. Certificate Issuance</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Authorized staff issue certificates through the issuer portal. Each certificate
                  receives a unique ID, QR verification token, and SHA-256 fingerprint.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-950">03. Public Verification</p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Anyone can scan the certificate&apos;s QR code or enter its ID to retrieve the
                  corresponding registry record.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-950">
                  04. Updates &amp; Discrepancy Reports
                </p>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Institutions can manage credential statuses, while users can report incorrect
                  information or suspected fraudulent certificates for review.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: PACKAGES & QUOTA TIERS (EMBEDDED ON PUBLIC PAGE) */}
      <section id="packages-section" className="border-t border-b border-slate-200 bg-white py-4">
        <PackagesView
          currentOrg={currentOrg}
          isOrgAdmin={isOrgAdmin}
          onSelectTierForRegistration={onSelectTierForRegistration}
          onOrganizationUpdated={onOrganizationUpdated}
        />
      </section>

      {/* SECTION 5: INSTITUTIONAL ONBOARDING & FREQUENTLY ASKED QUESTIONS */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Institutional Onboarding
            </p>
            <h2 className="text-2xl font-bold text-slate-950 [text-wrap:balance]">
              Start Issuing Verifiable Credentials
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Register your institution and complete the verification process to access your issuer
              portal.
            </p>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your institution starts with 20 free certificate credits after approval. You can
              upgrade your package as your issuance requirements grow.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <span>Register Institution</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs text-slate-500">Already registered?</span>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                Issuer Sign In
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-slate-200/80 pt-6 lg:pt-0 lg:pl-8 space-y-4">
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Frequently Asked Questions
            </p>
            <div className="divide-y divide-slate-200/80">
              <div className="pb-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  How can I verify a certificate?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Scan the QR code printed on the certificate or enter its Certificate ID on the
                  CertiShield verification page. The registry will display the corresponding
                  credential information and current status.
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  Can anyone verify a certificate?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Yes. Public credential verification is available without registration or sign-in.
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  How does QR verification help detect fake certificates?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Each issued certificate has a unique QR verification token linked to its registry
                  record. Scanning the QR code retrieves the registered credential details, allowing
                  users to compare them with the presented document.
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  Can an institution manage multiple staff members?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Yes. Institution Administrators can invite, manage, and deactivate Certificate
                  Operators according to their package&apos;s seat limits.
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  What happens if a certificate contains incorrect information?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Users can submit a discrepancy report from the verification page. The report is
                  forwarded to the issuing institution for review.
                </p>
              </div>
              <div className="pt-4">
                <h3 className="text-sm font-semibold text-slate-950">
                  Can an institution revoke an issued certificate?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Yes. Authorized institutional users can revoke credentials. The updated status is
                  reflected in subsequent public verification checks.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {showScannerModal && (
        <QrScannerModal
          initialMode={scannerInitialMode}
          onDetected={(rawScanned) => {
            setShowScannerModal(false);
            const parsed = extractVerificationQuery(rawScanned);
            setQueryInput(parsed.value);
            void runVerification(parsed.value, parsed.mode);
          }}
          onClose={() => setShowScannerModal(false)}
        />
      )}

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
