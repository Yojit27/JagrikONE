import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { EvidenceItem } from '../lib/supabaseSchema';
import {
  compressImageToThumbnail,
  DEFAULT_IMAGE_QUALITY,
  DEFAULT_MAX_IMAGE_WIDTH,
  formatBytes,
  formatEvidenceTimestamp,
  MAX_EVIDENCE_FILES_PER_CASE,
} from '../lib/imageUtils';
import { CameraCaptureModal, type CameraCaptureResult } from './CameraCaptureModal';
import { useLanguage } from '../i18n/LanguageContext';

export interface DraftScreenshot {
  id: string;
  label: string;
  dataUrl: string;
  sizeBytes: number;
  uploadedAt: string;
  blurSensitive: boolean;
}

interface EvidenceUploaderProps {
  items: Array<DraftScreenshot | EvidenceItem>;
  maxFiles?: number;
  compact?: boolean;
  defaultBlur?: boolean;
  allowBlurredPublicPreview?: boolean;
  onAllowBlurredPublicPreviewChange?: (next: boolean) => void;
  showPublicPreviewToggle?: boolean;
  onAddItems: (newItems: DraftScreenshot[]) => void;
  onRemoveItem: (id: string) => void;
  onToggleBlurItem?: (id: string) => void;
  onError?: (msg: string) => void;
  title?: string;
  subtitle?: string;
}

export function EvidenceUploader({
  items,
  maxFiles = MAX_EVIDENCE_FILES_PER_CASE,
  compact = false,
  defaultBlur = true,
  allowBlurredPublicPreview = false,
  onAllowBlurredPublicPreviewChange,
  showPublicPreviewToggle = false,
  onAddItems,
  onRemoveItem,
  onToggleBlurItem,
  onError,
  title,
  subtitle,
}: EvidenceUploaderProps) {
  const { t } = useLanguage();
  const resolvedTitle = title ?? t('ev.title');
  const resolvedSubtitle = subtitle ?? t('ev.subtitle');
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [blurRecommended, setBlurRecommended] = useState(defaultBlur);
  const [lightboxItem, setLightboxItem] = useState<DraftScreenshot | EvidenceItem | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  const reportError = useCallback(
    (msg: string) => {
      setLocalError(msg);
      onError?.(msg);
    },
    [onError]
  );

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      setLocalError(null);
      const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        reportError('Please choose image files (PNG, JPG, WebP) for screenshot evidence.');
        return;
      }

      const remainingSlots = maxFiles - items.length;
      if (remainingSlots <= 0) {
        reportError(`You can attach up to ${maxFiles} screenshots. Remove one to add another.`);
        return;
      }

      const accepted = imageFiles.slice(0, remainingSlots);
      if (imageFiles.length > remainingSlots) {
        reportError(`Only the first ${remainingSlots} image(s) were added (max ${maxFiles}).`);
      }

      setProcessing(true);
      try {
        const compressed: DraftScreenshot[] = [];
        for (const file of accepted) {
          const result = await compressImageToThumbnail(
            file,
            DEFAULT_MAX_IMAGE_WIDTH,
            DEFAULT_IMAGE_QUALITY
          );
          const ext = result.mimeType === 'image/webp' ? 'webp' : 'jpg';
          compressed.push({
            id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            label: file.name || `screenshot-${compressed.length + 1}.${ext}`,
            dataUrl: result.dataUrl,
            sizeBytes: result.sizeBytes,
            uploadedAt: formatEvidenceTimestamp(),
            blurSensitive: blurRecommended,
          });
        }
        onAddItems(compressed);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not process one of the selected images. Try a smaller PNG or JPG under 2 MB.';
        reportError(msg);
      } finally {
        setProcessing(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [items.length, maxFiles, blurRecommended, onAddItems, reportError]
  );

  const handleCameraCapture = useCallback(
    (capture: CameraCaptureResult) => {
      setLocalError(null);
      const remainingSlots = maxFiles - items.length;
      if (remainingSlots <= 0) {
        reportError(`You can attach up to ${maxFiles} screenshots. Remove one to add another.`);
        return;
      }
      onAddItems([
        {
          id: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          label: `camera-evidence-${new Date().toTimeString().slice(0, 8).replace(/:/g, '-')}.jpg`,
          dataUrl: capture.dataUrl,
          sizeBytes: capture.sizeBytes,
          uploadedAt: formatEvidenceTimestamp(),
          blurSensitive: blurRecommended,
        },
      ]);
    },
    [items.length, maxFiles, blurRecommended, onAddItems, reportError]
  );

  // Support Ctrl+V / Cmd+V paste on the uploader container
  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;
      const files: File[] = [];
      for (let i = 0; i < clipboardItems.length; i++) {
        const item = clipboardItems[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            files.push(
              new File(
                [file],
                `pasted-screenshot-${new Date().toTimeString().slice(0, 8).replace(/:/g, '-')}.png`,
                { type: file.type || 'image/png' }
              )
            );
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleFiles(files);
      }
    },
    [handleFiles]
  );

  useEffect(() => {
    if (!lightboxItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxItem]);

  const isBlurred = (item: DraftScreenshot | EvidenceItem): boolean => {
    if ('blurSensitive' in item && typeof item.blurSensitive === 'boolean') {
      return item.blurSensitive;
    }
    if ('redactedPreview' in item) {
      return Boolean(item.redactedPreview);
    }
    return blurRecommended;
  };

  return (
    <div
      ref={dropZoneRef}
      onPaste={handlePaste}
      tabIndex={0}
      className="flex flex-col gap-2.5 focus:outline-none"
    >
      {/* Header + Global Blur Toggle Chip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-label text-label-md text-dark-on-card">{resolvedTitle}</span>
            <span className="font-mono text-[11px] text-primary tabular-nums">
              {items.length}/{maxFiles}
            </span>
          </div>
          {!compact && (
            <span className="font-label text-label-sm text-dark-muted">{resolvedSubtitle}</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setBlurRecommended((v) => !v)}
          aria-pressed={blurRecommended}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] transition-colors whitespace-nowrap ${
            blurRecommended
              ? 'bg-primary/15 border-primary text-primary'
              : 'bg-dark-surface border-dark-outline text-dark-muted hover:text-dark-on-surface'
          }`}
        >
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            {blurRecommended ? 'visibility_off' : 'visibility'}
          </span>
          <span>{t('ev.blurToggle')}</span>
        </button>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer?.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-sm border border-dashed transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          compact ? 'p-3' : 'p-4'
        } ${
          dragging
            ? 'border-primary bg-primary/10'
            : 'border-dark-outline bg-dark-card/70 hover:border-primary/60'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="material-symbols-outlined text-headline-md text-primary shrink-0"
            aria-hidden="true"
          >
            {processing ? 'progress_activity' : 'add_photo_alternate'}
          </span>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-body text-body-md text-dark-on-surface">
              {processing ? t('ev.processing') : t('ev.dropPrompt')}
            </span>
            <span className="font-mono text-[11px] text-dark-muted">
              Max 900px WebP/JPEG (≤ 350 KB) · reject &gt; 2 MB · max {maxFiles} files
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => e.target.files && void handleFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            disabled={processing || items.length >= maxFiles}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm hover:border-primary hover:text-primary disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              upload
            </span>
            <span>{t('ev.chooseFiles')}</span>
          </button>
          <button
            type="button"
            disabled={processing || items.length >= maxFiles}
            onClick={() => setCameraOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-sm bg-dark-surface border border-dark-outline text-dark-on-surface font-label text-label-sm hover:border-primary hover:text-primary disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              photo_camera
            </span>
            <span>{t('ev.camera')}</span>
          </button>
        </div>
      </div>

      {localError && (
        <span className="font-mono text-[11px] text-danger">{localError}</span>
      )}

      {/* Optional public blurred preview consent */}
      {showPublicPreviewToggle && items.length > 0 && onAllowBlurredPublicPreviewChange && (
        <button
          type="button"
          onClick={() => onAllowBlurredPublicPreviewChange(!allowBlurredPublicPreview)}
          className="px-3 py-2 rounded-sm bg-dark-surface border border-dark-outline flex items-start gap-2 text-left"
        >
          <span className="material-symbols-outlined text-primary text-title-md shrink-0" aria-hidden="true">
            {allowBlurredPublicPreview ? 'check_box' : 'check_box_outline_blank'}
          </span>
          <span className="font-label text-label-sm text-dark-muted">
            <strong className="text-dark-on-surface">Allow blurred preview</strong> in public{' '}
            <strong className="text-primary">All Reports</strong> (off by default — when off, others only see{' '}
            <em>“Evidence attached · hidden for privacy”</em>).
          </span>
        </button>
      )}

      {/* Thumbnail Grid */}
      {items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
          {items.map((item) => {
            const blurred = isBlurred(item);
            const hasImage = Boolean(item.dataUrl);
            const sizeBytes = 'sizeBytes' in item ? item.sizeBytes : undefined;

            return (
              <div
                key={item.id}
                className="rounded-sm bg-dark-card border border-dark-outline overflow-hidden flex flex-col"
              >
                <div
                  role={hasImage ? 'button' : undefined}
                  tabIndex={hasImage ? 0 : undefined}
                  onClick={() => hasImage && setLightboxItem(item)}
                  onKeyDown={(e) => {
                    if (hasImage && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setLightboxItem(item);
                    }
                  }}
                  className={`relative h-28 bg-dark-surface overflow-hidden ${
                    hasImage ? 'cursor-pointer group' : ''
                  }`}
                >
                  {hasImage ? (
                    <img
                      src={item.dataUrl}
                      alt={item.label}
                      className={`w-full h-full object-cover transition-transform duration-200 ${
                        blurred ? 'blur-md scale-110' : 'group-hover:scale-105'
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-dark-muted font-mono text-[11px]">
                      <span className="material-symbols-outlined text-title-lg text-primary" aria-hidden="true">
                        description
                      </span>
                      <span>Saved record</span>
                    </div>
                  )}

                  {blurred && hasImage && (
                    <div className="absolute inset-0 bg-dark-surface/45 flex items-center justify-center p-2">
                      <span className="px-2 py-0.5 rounded-sm bg-dark-surface/90 border border-primary/50 font-mono text-[10px] text-primary tracking-wide uppercase">
                        [REDACTED FOR PRIVACY]
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    aria-label={`Remove ${item.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveItem(item.id);
                    }}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-sm bg-dark-surface/90 border border-dark-outline text-dark-on-surface hover:border-danger hover:text-danger inline-flex items-center justify-center"
                  >
                    <span className="material-symbols-outlined text-title-md leading-none" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>

                <div className="p-2 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-dark-on-card truncate" title={item.label}>
                      {item.label}
                    </span>
                    {onToggleBlurItem && hasImage && (
                      <button
                        type="button"
                        onClick={() => onToggleBlurItem(item.id)}
                        className="font-mono text-[10px] text-primary hover:underline shrink-0"
                      >
                        {blurred ? t('ev.unblur') : t('ev.blur')}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-dark-muted tabular-nums">
                    <span className="truncate">{item.uploadedAt}</span>
                    <span className="shrink-0">{formatBytes(sizeBytes)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Screen Lightbox Preview Modal */}
      <CameraCaptureModal
        open={cameraOpen}
        mode="photo"
        onClose={() => setCameraOpen(false)}
        onCapture={handleCameraCapture}
      />

      {lightboxItem && lightboxItem.dataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Evidence screenshot preview"
          onClick={() => setLightboxItem(null)}
          className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/92 flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-enter relative w-full max-w-3xl rounded-sm bg-dark-card border border-dark-outline overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 border-b border-dark-outline bg-dark-surface flex items-center justify-between gap-3">
              <div className="flex flex-col min-w-0">
                <span className="font-title text-title-md text-dark-on-surface truncate">
                  {lightboxItem.label}
                </span>
                <span className="font-mono text-[11px] text-dark-muted">
                  {lightboxItem.uploadedAt}
                  {'sizeBytes' in lightboxItem && lightboxItem.sizeBytes
                    ? ` · ${formatBytes(lightboxItem.sizeBytes)}`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Close preview"
                className="w-9 h-9 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface hover:border-primary hover:text-primary inline-flex items-center justify-center shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>
            <div className="relative bg-dark-surface flex items-center justify-center p-4 max-h-[75dvh] overflow-auto">
              <img
                src={lightboxItem.dataUrl}
                alt={lightboxItem.label}
                className={`max-h-[68dvh] w-auto object-contain rounded-sm ${
                  isBlurred(lightboxItem) ? 'blur-lg' : ''
                }`}
              />
              {isBlurred(lightboxItem) && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="px-3 py-1.5 rounded-sm bg-dark-surface/90 border border-primary font-mono text-mono-sm text-primary uppercase">
                    [REDACTED FOR PRIVACY]
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
