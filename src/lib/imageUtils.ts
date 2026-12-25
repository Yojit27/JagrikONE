export const MAX_RAW_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB hard reject
export const TARGET_COMPRESSED_BYTES = 350 * 1024; // 350 KB target ceiling
export const DEFAULT_MAX_IMAGE_WIDTH = 900; // 900px max width
export const DEFAULT_IMAGE_QUALITY = 0.68; // 0.68 WebP/JPEG quality
export const MAX_EVIDENCE_FILES_PER_CASE = 5;

export interface CompressedImageResult {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

function estimateBase64Bytes(dataUrl: string): number {
  const base64Part = dataUrl.split(',')[1] || '';
  return Math.round((base64Part.length * 3) / 4);
}

let cachedWebpSupport: boolean | null = null;
export function supportsWebpEncoding(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedWebpSupport = c.toDataURL('image/webp', 0.68).startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

/**
 * Resize and compress an uploaded/pasted image client-side so Supabase Free-Tier
 * Storage (1 GB) and localStorage stay tiny:
 * - Hard rejects files > 2 MB with a friendly message
 * - Resizes max width to 900px
 * - Encodes WebP (fallback JPEG) at quality 0.68
 * - Progressively tightens quality/width if needed to stay <= 350 KB
 */
export function compressImageToThumbnail(
  file: File,
  maxWidth = DEFAULT_MAX_IMAGE_WIDTH,
  quality = DEFAULT_IMAGE_QUALITY
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      reject(
        new Error(
          `"${file.name || 'Image'}" is ${formatBytes(file.size)}. Please choose an image under 2 MB.`
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const naturalW = img.naturalWidth || img.width || 1;
        const naturalH = img.naturalHeight || img.height || 1;
        const mimeType: 'image/webp' | 'image/jpeg' = supportsWebpEncoding()
          ? 'image/webp'
          : 'image/jpeg';

        const encodeAttempt = (attemptMaxW: number, attemptQuality: number) => {
          const ratio = naturalW > attemptMaxW ? attemptMaxW / naturalW : 1;
          const targetW = Math.max(1, Math.round(naturalW * ratio));
          const targetH = Math.max(1, Math.round(naturalH * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas context unavailable.');
          }
          // Subtle dark fill prevents transparent PNG edges turning black weirdly
          ctx.fillStyle = '#19272D';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL(mimeType, attemptQuality);
          return {
            dataUrl,
            sizeBytes: estimateBase64Bytes(dataUrl),
            width: targetW,
            height: targetH,
            mimeType,
          };
        };

        try {
          // Primary Free-Tier pass: 900px @ 0.68
          let best = encodeAttempt(maxWidth, quality);
          const fallbackSteps: Array<[number, number]> = [
            [maxWidth, 0.56],
            [Math.min(maxWidth, 760), 0.5],
            [Math.min(maxWidth, 640), 0.42],
            [Math.min(maxWidth, 560), 0.34],
          ];
          for (const [w, q] of fallbackSteps) {
            if (best.sizeBytes <= TARGET_COMPRESSED_BYTES) break;
            best = encodeAttempt(w, q);
          }
          resolve(best);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Could not compress image.'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatEvidenceTimestamp(date = new Date()): string {
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
