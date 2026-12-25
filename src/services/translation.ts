import { fetchWithTimeout } from './ai';

const CACHE_PREFIX = 'j1_tr_v1_';
const BATCH_DEBOUNCE_MS = 150;
const MAX_BATCH_SIZE = 20;
const RATE_LIMIT_COOLDOWN_MS = 30_000;

const LANG_ENGLISH_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  bn: 'Bengali (Bangla script)',
  mr: 'Marathi (Devanagari script)',
  te: 'Telugu script',
  ta: 'Tamil script',
  gu: 'Gujarati script',
  kn: 'Kannada script',
  ml: 'Malayalam script',
  pa: 'Punjabi (Gurmukhi script)',
  or: 'Odia script',
  ur: 'Urdu (Nastaliq/Arabic script)',
};

const TARGET_SCRIPT_REGEX: Record<string, RegExp> = {
  hi: /[\u0900-\u097F]/g,
  mr: /[\u0900-\u097F]/g,
  bn: /[\u0980-\u09FF]/g,
  gu: /[\u0A80-\u0AFF]/g,
  pa: /[\u0A00-\u0A7F]/g,
  or: /[\u0B00-\u0B7F]/g,
  ta: /[\u0B80-\u0BFF]/g,
  te: /[\u0C00-\u0C7F]/g,
  kn: /[\u0C80-\u0CFF]/g,
  ml: /[\u0D00-\u0D7F]/g,
  ur: /[\u0600-\u06FF]/g,
};

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Returns true if the text is predominantly already written in the target script
 * (or contains no letters to translate — e.g., pure numbers/codes/URLs).
 */
export function isAlreadyInTargetScript(text: string, targetLangCode: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return true;

  const target = (targetLangCode || 'en').toLowerCase().slice(0, 2);
  // Skip pure numbers, phone numbers, punctuation, reference codes, or bare URLs
  if (!/[a-zA-Z\u0600-\u0D7F]/.test(clean)) return true;
  if (/^https?:\/\/\S+$/i.test(clean)) return true;

  if (target === 'en') return true;

  const scriptRx = TARGET_SCRIPT_REGEX[target];
  if (!scriptRx) return false;

  const targetMatches = clean.match(scriptRx)?.length || 0;
  if (targetMatches === 0) return false;

  const latinMatches = clean.match(/[a-zA-Z]/g)?.length || 0;
  // Already in target script when target-script letters make up >= 60% of all letters
  return targetMatches / (targetMatches + latinMatches) >= 0.6;
}

const MAX_CACHE_ENTRIES = 250;
const MAX_CACHE_BYTES = 400 * 1024; // ~400 KB budget for cached translations
const memCache = new Map<string, string>();
const inflight = new Map<string, Promise<TranslateTextResult>>();

export interface TranslateTextResult {
  text: string;
  translated: boolean;
  source: 'cache' | 'gemini' | 'original';
}

function getTranslationCacheKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        keys.push(k);
      }
    }
  } catch {
    // ignore storage errors
  }
  return keys;
}

/**
 * Automatically trims old `j1_tr_v1_*` entries from localStorage so browser
 * storage never hits quota on Free-Tier/mobile devices.
 */
export function trimTranslationCache(removeFraction = 0.5): number {
  const keys = getTranslationCacheKeys();
  if (keys.length === 0) return 0;
  const toRemoveCount = Math.max(1, Math.ceil(keys.length * removeFraction));
  const targets = keys.slice(0, toRemoveCount);
  let removed = 0;
  for (const k of targets) {
    try {
      window.localStorage.removeItem(k);
      memCache.delete(k.slice(CACHE_PREFIX.length));
      removed += 1;
    } catch {
      // ignore
    }
  }
  return removed;
}

function enforceTranslationCacheBudget(): void {
  try {
    const keys = getTranslationCacheKeys();
    if (keys.length >= MAX_CACHE_ENTRIES) {
      trimTranslationCache(0.4);
      return;
    }
    let totalChars = 0;
    for (const k of keys) {
      const v = window.localStorage.getItem(k);
      if (v) totalChars += k.length + v.length;
    }
    if (totalChars * 2 >= MAX_CACHE_BYTES) {
      trimTranslationCache(0.4);
    }
  } catch {
    // ignore storage inspection errors
  }
}

function readCache(key: string): string | null {
  if (memCache.has(key)) return memCache.get(key) || null;
  try {
    const val = window.localStorage.getItem(CACHE_PREFIX + key);
    if (val) {
      memCache.set(key, val);
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCache(key: string, value: string): void {
  memCache.set(key, value);
  try {
    enforceTranslationCacheBudget();
    window.localStorage.setItem(CACHE_PREFIX + key, value);
  } catch {
    // Quota exceeded — trim old j1_tr_v1_* entries and retry once
    try {
      trimTranslationCache(0.5);
      window.localStorage.setItem(CACHE_PREFIX + key, value);
    } catch {
      // Give up silently on persistent storage restriction
    }
  }
}

/**
 * Synchronous cache read so <AutoTranslate /> can display cached text
 * immediately without queueing any network request.
 */
export function readCachedTranslation(text: string, targetLangCode: string): string | null {
  const clean = (text || '').trim();
  const target = (targetLangCode || 'en').toLowerCase().slice(0, 2);
  if (!clean || target === 'en') return null;
  return readCache(`${target}_${simpleHash(clean)}`);
}

// --- Free-Tier Request Deduplicator + 150ms Batch Queue + 1-at-a-time Lock + 30s 429 Cooldown ---
interface QueuedItem {
  cacheKey: string;
  text: string;
  target: string;
  sourceLangCode: string;
  resolve: (result: TranslateTextResult) => void;
}

const pendingByTarget = new Map<string, QueuedItem[]>();
let flushTimer: number | null = null;
let isFlushing = false;
let cooldownUntil = 0;

function resolveWithOriginal(items: QueuedItem[]) {
  for (const item of items) {
    inflight.delete(item.cacheKey);
    item.resolve({ text: item.text, translated: false, source: 'original' });
  }
}

function scheduleFlush() {
  if (flushTimer !== null || isFlushing) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushNextBatch();
  }, BATCH_DEBOUNCE_MS);
}

async function flushNextBatch(): Promise<void> {
  if (isFlushing) return;

  // Pick the first language queue that has waiting items
  const nextEntry = Array.from(pendingByTarget.entries()).find(([, q]) => q.length > 0);
  if (!nextEntry) return;

  const [target, queue] = nextEntry;
  const batch = queue.splice(0, MAX_BATCH_SIZE);
  if (queue.length === 0) {
    pendingByTarget.delete(target);
  }

  // Respect active 429 cooldown — don't hammer the Free Tier API
  if (Date.now() < cooldownUntil) {
    resolveWithOriginal(batch);
    if (pendingByTarget.size > 0) scheduleFlush();
    return;
  }

  isFlushing = true;
  const targetName = LANG_ENGLISH_NAMES[target] || 'English';
  const sourceLang = batch[0]?.sourceLangCode || 'auto';

  try {
    const resp = await fetchWithTimeout(
      '/api/translate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          batch.length === 1
            ? {
                text: batch[0].text,
                sourceLang,
                targetLang: targetName,
              }
            : {
                items: batch.map((b) => b.text),
                sourceLang,
                targetLang: targetName,
              }
        ),
      },
      12000
    );

    if (resp.ok) {
      const data = (await resp.json()) as {
        translatedText?: string;
        translations?: string[];
      };

      if (batch.length === 1) {
        const out = data?.translatedText?.trim();
        const item = batch[0];
        inflight.delete(item.cacheKey);
        if (out) {
          writeCache(item.cacheKey, out);
          item.resolve({ text: out, translated: out !== item.text, source: 'gemini' });
        } else {
          item.resolve({ text: item.text, translated: false, source: 'original' });
        }
      } else if (Array.isArray(data?.translations) && data.translations.length === batch.length) {
        batch.forEach((item, i) => {
          inflight.delete(item.cacheKey);
          const rawOut = data.translations![i];
          const out = typeof rawOut === 'string' ? rawOut.trim() : '';
          if (out) {
            writeCache(item.cacheKey, out);
            item.resolve({ text: out, translated: out !== item.text, source: 'gemini' });
          } else {
            item.resolve({ text: item.text, translated: false, source: 'original' });
          }
        });
      } else {
        console.warn('[translate batch] unexpected response shape; keeping original text');
        resolveWithOriginal(batch);
      }
    } else if (resp.status === 429) {
      cooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      let errMsg = '';
      try {
        const errData = (await resp.json()) as { error?: string };
        errMsg = errData?.error || '';
      } catch {
        // ignore
      }
      console.warn(
        `[translate cooldown 30s] HTTP 429${errMsg ? `: ${errMsg}` : ''}; pausing auto-translation`
      );
      resolveWithOriginal(batch);
    } else {
      console.warn(`[translate fallback] HTTP ${resp.status}`);
      resolveWithOriginal(batch);
    }
  } catch (err: any) {
    console.warn('[translate fallback]', err?.message || err);
    resolveWithOriginal(batch);
  } finally {
    isFlushing = false;
    // Drain any remaining batches sequentially (max 1 in-flight request at a time)
    if (pendingByTarget.size > 0) {
      scheduleFlush();
    }
  }
}

/**
 * Runtime translation helper for dynamic / seeded / user-generated text.
 * Free-Tier optimized:
 * - Never calls the API for English ('en') or text already in target script
 * - Checks memory + localStorage (j1_tr_v1_*) FIRST
 * - Deduplicates identical in-flight requests
 * - Batches pending strings within 150ms into ONE /api/translate call
 * - Enforces max 1 in-flight request at a time and 30s cooldown on HTTP 429
 */
export async function translateText(
  text: string,
  targetLangCode: string,
  sourceLangCode = 'auto'
): Promise<TranslateTextResult> {
  const clean = (text || '').trim();
  const target = (targetLangCode || 'en').toLowerCase().slice(0, 2);

  if (!clean || target === 'en' || isAlreadyInTargetScript(clean, target)) {
    return { text: clean, translated: false, source: 'original' };
  }

  const cacheKey = `${target}_${simpleHash(clean)}`;
  const cached = readCache(cacheKey);
  if (cached) {
    return { text: cached, translated: cached !== clean, source: 'cache' };
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  if (Date.now() < cooldownUntil) {
    return { text: clean, translated: false, source: 'original' };
  }

  const promise = new Promise<TranslateTextResult>((resolve) => {
    const queue = pendingByTarget.get(target) || [];
    queue.push({
      cacheKey,
      text: clean,
      target,
      sourceLangCode,
      resolve,
    });
    pendingByTarget.set(target, queue);
    scheduleFlush();
  });

  inflight.set(cacheKey, promise);
  return promise;
}
