import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { useLanguage } from '../i18n/LanguageContext';
import {
  DEFAULT_IMAGE_QUALITY,
  DEFAULT_MAX_IMAGE_WIDTH,
  formatBytes,
  MAX_RAW_IMAGE_BYTES,
  supportsWebpEncoding,
} from '../lib/imageUtils';

export interface CameraCaptureResult {
  dataUrl: string;
  sizeBytes: number;
  qrText?: string;
}

interface CameraCaptureModalProps {
  open: boolean;
  mode: 'photo' | 'qr';
  onClose: () => void;
  onCapture: (result: CameraCaptureResult) => void;
}

type CameraPermState = 'prompt' | 'requesting' | 'granted' | 'denied' | 'unavailable';

const MAX_DIM = DEFAULT_MAX_IMAGE_WIDTH;
const JPEG_QUALITY = DEFAULT_IMAGE_QUALITY;

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.round((base64.length * 3) / 4);
}

async function decodeQrFromCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  // 1) Try native BarcodeDetector when available
  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const Detector = (window as any).BarcodeDetector;
      const detector = new Detector({ formats: ['qr_code'] });
      const codes = await detector.detect(canvas);
      if (Array.isArray(codes) && codes[0]?.rawValue) {
        return String(codes[0].rawValue);
      }
    } catch {
      // Fall back to jsQR
    }
  }

  // 2) Safe fallback via jsQR on canvas image data
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imgData.data, imgData.width, imgData.height);
    return decoded?.data || null;
  } catch {
    return null;
  }
}

export function CameraCaptureModal({
  open,
  mode,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const { t } = useLanguage();
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [permState, setPermState] = useState<CameraPermState>('prompt');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [previewBytes, setPreviewBytes] = useState(0);
  const [qrDecoded, setQrDecoded] = useState<string | null>(null);
  const [qrWarning, setQrWarning] = useState<string | null>(null);
  const [decoding, setDecoding] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const openRef = useRef(open);
  const requestIdRef = useRef(0);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
  }, []);

  const handleClose = useCallback(() => {
    requestIdRef.current += 1;
    stopStream();
    onClose();
  }, [stopStream, onClose]);

  const classifyMediaError = useCallback(
    (err: any): { state: CameraPermState; message: string } => {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        return { state: 'denied', message: t('cam.denied') };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return { state: 'unavailable', message: t('cam.permUnavailableBody') };
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return { state: 'unavailable', message: t('cam.notReadable') };
      }
      return { state: 'unavailable', message: t('cam.genericError') };
    },
    [t]
  );

  const detectMultipleCameras = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setHasMultipleCameras(videoInputs.length > 1);
    } catch {
      // ignore unsupported enumerateDevices
    }
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      const reqId = ++requestIdRef.current;
      stopStream();
      setPreviewDataUrl(null);
      setQrDecoded(null);
      setQrWarning(null);
      setErrorMsg(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setPermState('unavailable');
        setErrorMsg(t('cam.unsupported'));
        return;
      }

      setPermState('requesting');

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetFacing } },
          audio: false,
        });
      } catch (err: any) {
        if (reqId !== requestIdRef.current || !openRef.current) return;
        const name = err?.name || '';
        if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } catch (retryErr: any) {
            if (reqId !== requestIdRef.current || !openRef.current) return;
            const info = classifyMediaError(retryErr);
            setPermState(info.state);
            setErrorMsg(info.message);
            return;
          }
        } else {
          const info = classifyMediaError(err);
          setPermState(info.state);
          setErrorMsg(info.message);
          return;
        }
      }

      // Guard against modal closing or re-requesting while getUserMedia was awaiting
      if (reqId !== requestIdRef.current || !openRef.current) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
        return;
      }

      streamRef.current = stream;
      setPermState('granted');
      void detectMultipleCameras();
    },
    [stopStream, classifyMediaError, detectMultipleCameras, t]
  );

  // Attach active stream once <video> mounts in the 'granted' live state
  useEffect(() => {
    if (open && permState === 'granted' && !previewDataUrl && streamRef.current && videoRef.current) {
      const video = videoRef.current;
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
      }
      video.play().catch(() => {
        // Autoplay promise may resolve later when playsInline + muted are active
      });
    }
  }, [open, permState, previewDataUrl]);

  // Safely check existing camera permission state on modal open
  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      stopStream();
      setPreviewDataUrl(null);
      setQrDecoded(null);
      setQrWarning(null);
      setErrorMsg(null);
      setHasMultipleCameras(false);
      return;
    }

    let cancelled = false;
    let statusObj: PermissionStatus | null = null;

    setPreviewDataUrl(null);
    setQrDecoded(null);
    setQrWarning(null);
    setErrorMsg(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setPermState('unavailable');
      setErrorMsg(t('cam.unsupported'));
      return;
    }

    const inspectPermission = async () => {
      try {
        if (!navigator.permissions?.query) {
          if (!cancelled) setPermState('prompt');
          return;
        }
        statusObj = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        if (cancelled) return;

        if (statusObj.state === 'granted') {
          void startCamera(facingMode);
        } else if (statusObj.state === 'denied') {
          setPermState('denied');
          setErrorMsg(t('cam.denied'));
        } else {
          setPermState('prompt');
        }

        statusObj.onchange = () => {
          if (cancelled || !statusObj) return;
          if (statusObj.state === 'denied') {
            stopStream();
            setPermState('denied');
            setErrorMsg(t('cam.denied'));
          } else if (statusObj.state === 'prompt') {
            stopStream();
            setPermState('prompt');
            setErrorMsg(null);
          }
        };
      } catch {
        // Browsers that don't support 'camera' in Permissions API fail silently to 'prompt'
        if (!cancelled) setPermState('prompt');
      }
    };

    void inspectPermission();

    return () => {
      cancelled = true;
      if (statusObj) {
        statusObj.onchange = null;
      }
      requestIdRef.current += 1;
      stopStream();
    };
    // Intentionally run only when modal opens/closes (facing switches invoke startCamera directly)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape key closes modal and stops stream immediately
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startCamera(next);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const scale = Math.min(1, MAX_DIM / Math.max(vw, vh));
    const tw = Math.max(1, Math.round(vw * scale));
    const th = Math.max(1, Math.round(vh * scale));

    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, tw, th);

    const mime = supportsWebpEncoding() ? 'image/webp' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, JPEG_QUALITY);
    const sizeBytes = estimateDataUrlBytes(dataUrl);

    // Stop camera tracks immediately on capture so the LED never stays stuck on
    stopStream();

    setPreviewDataUrl(dataUrl);
    setPreviewBytes(sizeBytes);
    setQrWarning(null);
    setQrDecoded(null);

    if (mode === 'qr') {
      setDecoding(true);
      const found = await decodeQrFromCanvas(canvas);
      setDecoding(false);
      if (found) {
        setQrDecoded(found);
      } else {
        setQrWarning(t('cam.noQrDetected'));
      }
    }
  };

  const handleFileFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      setErrorMsg(
        `"${file.name || 'Image'}" is ${formatBytes(file.size)}. Please choose an image under 2 MB.`
      );
      e.target.value = '';
      return;
    }
    requestIdRef.current += 1;
    stopStream();
    setQrWarning(null);
    setQrDecoded(null);
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = async () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const scale = Math.min(1, MAX_DIM / Math.max(img.width || 1, img.height || 1));
        const tw = Math.max(1, Math.round((img.width || 1) * scale));
        const th = Math.max(1, Math.round((img.height || 1) * scale));
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, tw, th);
        const mime = supportsWebpEncoding() ? 'image/webp' : 'image/jpeg';
        const compressed = canvas.toDataURL(mime, JPEG_QUALITY);
        setPreviewDataUrl(compressed);
        setPreviewBytes(estimateDataUrlBytes(compressed));

        if (mode === 'qr') {
          setDecoding(true);
          const found = await decodeQrFromCanvas(canvas);
          setDecoding(false);
          if (found) {
            setQrDecoded(found);
          } else {
            setQrWarning(t('cam.noQrDetected'));
          }
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUsePhoto = () => {
    if (!previewDataUrl) return;
    stopStream();
    onCapture({
      dataUrl: previewDataUrl,
      sizeBytes: previewBytes,
      qrText: qrDecoded || undefined,
    });
    onClose();
  };

  if (!open) return null;

  const isPreview = Boolean(previewDataUrl);
  const isLive = !isPreview && permState === 'granted';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'qr' ? t('cam.titleQr') : t('cam.titlePhoto')}
      onClick={handleClose}
      className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/92 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-xl rounded-sm bg-dark-card border border-dark-outline overflow-y-auto flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-dark-outline bg-dark-surface flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="material-symbols-outlined text-primary text-title-lg shrink-0"
              aria-hidden="true"
            >
              {mode === 'qr' ? 'qr_code_scanner' : 'photo_camera'}
            </span>
            <h2 className="font-title text-title-md text-dark-on-surface truncate">
              {mode === 'qr' ? t('cam.titleQr') : t('cam.titlePhoto')}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isLive && hasMultipleCameras && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex items-center gap-1 min-h-9 px-3 rounded-sm bg-dark-card border border-dark-outline font-mono text-[11px] text-dark-on-card hover:border-primary hover:text-primary"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  flip_camera_ios
                </span>
                <span className="hidden sm:inline">{t('cam.switchCamera')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('common.close')}
              className="w-10 h-10 sm:w-9 sm:h-9 shrink-0 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface hover:border-primary hover:text-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>

        {/* Hidden capture canvas + file input fallback */}
        <canvas ref={canvasRef} className="hidden" />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileFallback}
          className="hidden"
        />

        {/* Viewport */}
        <div className="relative bg-dark-surface aspect-[4/3] w-full overflow-hidden flex items-center justify-center">
          {/* 1. Pre-Permission Prompt Card */}
          {!isPreview && permState === 'prompt' && (
            <div className="p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-3.5 max-w-md">
              <div className="w-14 h-14 rounded-full bg-dark-elevated border border-primary flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-headline-md text-primary"
                  aria-hidden="true"
                >
                  {mode === 'qr' ? 'qr_code_scanner' : 'photo_camera'}
                </span>
              </div>
              <h3 className="font-headline text-headline-md text-dark-on-surface">
                {t('cam.permTitle')}
              </h3>
              <p className="font-body text-body-md text-dark-muted leading-relaxed">
                {t('cam.permBody')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex items-center gap-2 min-h-11 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    videocam
                  </span>
                  <span>{t('cam.permAllow')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-label-sm hover:border-primary hover:text-primary transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    upload
                  </span>
                  <span>{t('cam.permUploadInstead')}</span>
                </button>
              </div>
            </div>
          )}

          {/* 2. Requesting State */}
          {!isPreview && permState === 'requesting' && (
            <div className="p-6 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-14 h-14 rounded-full bg-dark-elevated border border-primary/60 flex items-center justify-center animate-pulse">
                <span
                  className="material-symbols-outlined text-headline-md text-primary"
                  aria-hidden="true"
                >
                  photo_camera
                </span>
              </div>
              <span className="font-mono text-mono-sm text-primary uppercase tracking-wider animate-pulse">
                {t('cam.permRequesting')}
              </span>
            </div>
          )}

          {/* 3. Granted Live Stream */}
          {isLive && (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          )}

          {isLive && mode === 'qr' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-52 h-52 sm:w-60 sm:h-60 rounded-sm border-2 border-primary/80 shadow-[0_0_0_9999px_rgba(25,39,45,0.45)]" />
            </div>
          )}

          {/* Captured / Uploaded Preview */}
          {isPreview && previewDataUrl && (
            <img
              src={previewDataUrl}
              alt="Captured preview"
              className="w-full h-full object-contain bg-dark-surface"
            />
          )}

          {/* 4. Denied State */}
          {!isPreview && permState === 'denied' && (
            <div className="p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-3 max-w-md">
              <div className="w-14 h-14 rounded-full bg-danger-surface border border-danger flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-headline-md text-danger"
                  aria-hidden="true"
                >
                  no_photography
                </span>
              </div>
              <h3 className="font-title text-title-lg text-dark-on-surface">
                {t('cam.permDeniedTitle')}
              </h3>
              <p className="font-body text-body-md text-dark-muted">
                {errorMsg || t('cam.denied')}
              </p>
              <p className="font-mono text-[11px] text-warn bg-dark-card border border-warn/30 rounded-sm px-3 py-2">
                {t('cam.permDeniedHint')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-10 px-4 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-label-sm hover:border-primary hover:text-primary"
                >
                  {t('cam.retry')}
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    upload
                  </span>
                  <span>{t('cam.permUploadInstead')}</span>
                </button>
              </div>
            </div>
          )}

          {/* 5. Unavailable State */}
          {!isPreview && permState === 'unavailable' && (
            <div className="p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-3 max-w-md">
              <div className="w-14 h-14 rounded-full bg-dark-elevated border border-warn/60 flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined text-headline-md text-warn"
                  aria-hidden="true"
                >
                  videocam_off
                </span>
              </div>
              <h3 className="font-title text-title-lg text-dark-on-surface">
                {t('cam.permUnavailableTitle')}
              </h3>
              <p className="font-body text-body-md text-dark-muted">
                {errorMsg || t('cam.permUnavailableBody')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    upload
                  </span>
                  <span>{t('cam.permUploadInstead')}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* QR status banner when in preview */}
        {isPreview && mode === 'qr' && (
          <div className="px-4 py-2.5 border-t border-dark-outline bg-dark-surface">
            {decoding ? (
              <span className="font-mono text-mono-sm text-primary">{t('cam.decodingQr')}</span>
            ) : qrDecoded ? (
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-[11px] text-safe uppercase">
                  {t('cam.qrSuccess')}
                </span>
                <span className="font-mono text-mono-sm text-dark-on-surface break-all">
                  {qrDecoded}
                </span>
              </div>
            ) : (
              <span className="font-mono text-[11px] text-warn">{qrWarning}</span>
            )}
          </div>
        )}

        {/* Controls Footer */}
        <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-dark-outline bg-dark-card flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-dark-muted max-w-[260px]">
            {t('cam.privacyNote')}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {isLive && (
              <>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="min-h-10 px-3 rounded-sm bg-dark-surface border border-dark-outline text-dark-muted font-label text-label-sm hover:border-primary hover:text-dark-on-surface"
                >
                  {t('cam.permUploadInstead')}
                </button>
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="inline-flex items-center gap-1.5 min-h-10 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {mode === 'qr' ? 'qr_code_scanner' : 'camera'}
                  </span>
                  <span>{mode === 'qr' ? t('cam.scanNow') : t('cam.capturePhoto')}</span>
                </button>
              </>
            )}

            {isPreview && (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-10 px-3.5 rounded-sm bg-dark-surface border border-dark-outline text-dark-on-surface font-label text-label-sm hover:border-primary"
                >
                  {t('cam.retake')}
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="min-h-10 px-3 rounded-sm bg-dark-surface border border-dark-outline text-dark-muted font-label text-label-sm hover:border-primary"
                >
                  {t('cam.permUploadInstead')}
                </button>
                <button
                  type="button"
                  onClick={handleUsePhoto}
                  className="inline-flex items-center gap-1.5 min-h-10 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    check
                  </span>
                  <span>{t('cam.usePhoto')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
