import { Check, Copy, Download, Printer, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, formatDateShort } from '../lib/api';
import { BRAND_LOGO_URL } from './BrandLogo';

interface QrLabelModalProps {
  certificate: {
    certificateId: string;
    holderName: string;
    title: string;
    organizationName: string;
    issueDate: string;
  };
  onClose: () => void;
}

export function QrLabelModal({ certificate, onClose }: QrLabelModalProps) {
  const [qrData, setQrData] = useState<{
    verifyUrl: string;
    svg: string;
    pngDataUrl: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ verifyUrl: string; svg: string; pngDataUrl: string }>(
      `/certificates/${encodeURIComponent(certificate.certificateId)}/qr`
    )
      .then((res) => {
        if (active) {
          setQrData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to generate QR code.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [certificate.certificateId]);

  const handleCopyUrl = async () => {
    if (!qrData) return;
    await navigator.clipboard.writeText(qrData.verifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPng = () => {
    if (!qrData) return;
    const link = document.createElement('a');
    link.href = qrData.pngDataUrl;
    link.download = `${certificate.certificateId}-qr.png`;
    link.click();
  };

  const handleDownloadSvg = () => {
    if (!qrData) return;
    const blob = new Blob([qrData.svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${certificate.certificateId}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 id="qr-modal-title" className="text-base font-semibold text-slate-900">
              Verification Label & QR Code
            </h3>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {certificate.certificateId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="flex h-56 items-center justify-center text-sm text-slate-500">
              Generating high-resolution QR label...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : qrData ? (
            <div className="space-y-5">
              {/* Printable Label Surface */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-2.5">
                    <img
                      src={qrData.pngDataUrl}
                      alt={`QR verification code for ${certificate.certificateId}`}
                      className="h-36 w-36"
                    />
                  </div>
                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <img
                        src={BRAND_LOGO_URL}
                        alt="CertiShield"
                        referrerPolicy="no-referrer"
                        className="h-5 w-5 rounded object-contain bg-white"
                      />
                      <p className="text-xs font-semibold tracking-wide text-blue-700">
                        CertiShield Official Verification Seal
                      </p>
                    </div>
                    <h4 className="mt-1.5 text-base font-bold text-slate-900 truncate">
                      {certificate.title}
                    </h4>
                    <p className="mt-0.5 text-sm font-medium text-slate-700">
                      {certificate.holderName}
                    </p>
                    <div className="mt-3 space-y-1 text-xs text-slate-600">
                      <p>
                        Issuer: <span className="font-medium text-slate-900">{certificate.organizationName}</span>
                      </p>
                      <p className="tabular-nums">
                        Issued: <span className="font-medium text-slate-900">{formatDateShort(certificate.issueDate)}</span>
                      </p>
                      <p className="font-mono tabular-nums text-slate-900">
                        ID: {certificate.certificateId}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="no-print space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Official Verification URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={qrData.verifyUrl}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Label</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
