import jsQR from 'jsqr';
import { Camera, ImageUp, QrCode, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { decodeQrFromImageFile } from '../lib/qrDecode';

interface QrScannerModalProps {
  initialMode?: 'camera' | 'upload';
  onDetected: (rawValue: string) => void;
  onClose: () => void;
}

export function QrScannerModal({
  initialMode = 'camera',
  onDetected,
  onClose,
}: QrScannerModalProps) {
  const [mode, setMode] = useState<'camera' | 'upload'>(initialMode);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState('');
  const [decodingFile, setDecodingFile] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedOnceRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setErrorMsg('');
    setCameraStatus('starting');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraStatus('error');
      setErrorMsg(
        'Camera scanning is unavailable in this browser context. Upload a QR or certificate image instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      await video.play();
      setCameraStatus('active');

      const scanFrame = () => {
        if (detectedOnceRef.current) return;
        const vid = videoRef.current;
        const canvas = canvasRef.current;
        if (vid && canvas && vid.readyState >= vid.HAVE_ENOUGH_DATA && vid.videoWidth > 0) {
          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, canvas.width, canvas.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (code?.data && code.data.trim()) {
              detectedOnceRef.current = true;
              stopCamera();
              onDetected(code.data.trim());
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      setCameraStatus('error');
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera access was declined. Allow camera permission in your browser or switch to Upload Image.'
          : 'Unable to start camera feed. You can switch to Upload QR Image below.';
      setErrorMsg(message);
    }
  }, [onDetected, stopCamera]);

  useEffect(() => {
    if (mode === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [mode, startCamera, stopCamera]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setDecodingFile(true);
    try {
      const res = await decodeQrFromImageFile(file);
      if (!res.qrPayload) {
        setErrorMsg(
          'No readable QR code was detected in that image. Try cropping closer to the QR square or entering the Certificate ID manually.'
        );
        return;
      }
      stopCamera();
      onDetected(res.qrPayload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to scan the uploaded image.');
    } finally {
      setDecodingFile(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-blue-700" />
            <div>
              <h2 id="qr-scanner-modal-title" className="text-base font-bold text-slate-950">
                Scan Certificate QR Code
              </h2>
              <p className="text-xs text-slate-500">
                Point your camera at the printed label or upload a QR image.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setMode('camera');
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'camera'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Live Camera Scan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setMode('upload');
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                mode === 'upload'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <ImageUp className="h-3.5 w-3.5" />
              <span>Upload QR Image</span>
            </button>
          </div>

          {mode === 'camera' ? (
            <div className="space-y-3">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                {cameraStatus === 'active' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-44 w-44 rounded-2xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)]" />
                  </div>
                )}
                {cameraStatus === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-xs text-slate-200">
                    <RefreshCw className="h-5 w-5 animate-spin text-blue-400" />
                    <span>Starting camera scanner...</span>
                  </div>
                )}
                {cameraStatus === 'error' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-xs text-slate-200">
                    <Camera className="h-8 w-8 text-slate-400" />
                    <p className="max-w-xs leading-relaxed text-slate-300">{errorMsg}</p>
                    <button
                      type="button"
                      onClick={() => setMode('upload')}
                      className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
                    >
                      Switch to Upload QR Image
                    </button>
                  </div>
                )}
              </div>
              <p className="text-center text-xs text-slate-500">
                Center the CertiShield QR code inside the blue frame for automatic verification.
              </p>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center hover:border-blue-600 hover:bg-blue-50/40 transition-colors">
              <ImageUp className="h-9 w-9 text-blue-700" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-950">
                  {decodingFile ? 'Scanning image for QR code...' : 'Select QR or Certificate Screenshot'}
                </p>
                <p className="text-xs text-slate-500">
                  Supports PNG, JPG, or WebP screenshots of a certificate QR label.
                </p>
              </div>
              <input
                type="file"
                accept="image/*"
                disabled={decodingFile}
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
          )}

          {errorMsg && mode === 'upload' && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
