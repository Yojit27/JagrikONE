import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * JagrikONE — Dual-Mode Supabase Client (Free-Tier Hardened)
 *
 * Reads Vite public env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
 * NEVER accepts or references a `service_role` key on the frontend.
 *
 * Free-Tier protections:
 * - Hard 8s abort timeout on every HTTP request via custom fetch wrapper
 * - Automatic runtime fallback to Local Demo Mode if the project is paused
 *   (HTTP 503/504, DNS/network failure, or timeout) — zero blank screens
 * - No Realtime WebSocket subscriptions opened
 * - `1930` Emergency Guide remains 100% static and offline-capable
 */

export const SUPABASE_TIMEOUT_MS = 8000;

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export type SupabaseKeyFormat =
  | 'publishable'
  | 'legacy-anon'
  | 'secret-rejected'
  | 'missing'
  | 'invalid';

export interface SupabaseConfigInspection {
  configured: boolean;
  urlValid: boolean;
  keyFormat: SupabaseKeyFormat;
  error?: string;
}

function isValidSupabaseUrl(value: string): boolean {
  if (!value || /YOUR_|MY_|EXAMPLE/i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function decodeJwtPayloadRole(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = JSON.parse(atob(padded)) as { role?: unknown };
    return typeof json.role === 'string' ? json.role : null;
  } catch {
    return null;
  }
}

export function inspectSupabaseKeyFormat(value: string): {
  valid: boolean;
  format: SupabaseKeyFormat;
  error?: string;
} {
  const trimmed = (value || '').trim();
  if (!trimmed || /YOUR_|MY_|EXAMPLE/i.test(trimmed)) {
    return { valid: false, format: 'missing', error: 'VITE_SUPABASE_ANON_KEY is missing.' };
  }

  // Strictly refuse secret / service_role keys on the client
  if (/^sb_secret_/i.test(trimmed) || /service_role/i.test(trimmed)) {
    return {
      valid: false,
      format: 'secret-rejected',
      error: 'Refused secret/service_role key. Use a public sb_publishable_... or anon JWT key.',
    };
  }

  // New Supabase publishable key format
  if (/^sb_publishable_[A-Za-z0-9._-]{10,}$/.test(trimmed)) {
    return { valid: true, format: 'publishable' };
  }

  // Legacy JWT anon key format (eyJ...)
  if (trimmed.startsWith('eyJ')) {
    const parts = trimmed.split('.');
    if (parts.length !== 3) {
      return {
        valid: false,
        format: 'invalid',
        error: 'Legacy JWT key is malformed (expected 3 dot-separated segments).',
      };
    }
    const role = decodeJwtPayloadRole(trimmed);
    if (role && role.toLowerCase() === 'service_role') {
      return {
        valid: false,
        format: 'secret-rejected',
        error: 'Refused legacy service_role JWT. Use the public anon JWT key.',
      };
    }
    return { valid: true, format: 'legacy-anon' };
  }

  return {
    valid: false,
    format: 'invalid',
    error: 'Unrecognized key format (expected sb_publishable_... or legacy eyJ... anon key).',
  };
}

export function inspectSupabaseConfig(): SupabaseConfigInspection {
  const urlValid = isValidSupabaseUrl(rawUrl);
  const keyCheck = inspectSupabaseKeyFormat(rawAnonKey);

  if (!urlValid && keyCheck.format === 'missing') {
    return {
      configured: false,
      urlValid: false,
      keyFormat: 'missing',
      error: 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set (Local Demo Mode).',
    };
  }
  if (!urlValid) {
    return {
      configured: false,
      urlValid: false,
      keyFormat: keyCheck.format,
      error: 'VITE_SUPABASE_URL is missing or not a valid http(s) URL.',
    };
  }
  if (!keyCheck.valid) {
    return {
      configured: false,
      urlValid: true,
      keyFormat: keyCheck.format,
      error: keyCheck.error,
    };
  }
  return {
    configured: true,
    urlValid: true,
    keyFormat: keyCheck.format,
  };
}

// --- Runtime Reachability & Auto-Pause Fallback State ---

type ModeListener = (mode: 'supabase' | 'demo', reason?: string) => void;
const modeListeners = new Set<ModeListener>();
let runtimeUnavailable = false;
let runtimeFallbackReason: string | undefined;

export function isPausedOrNetworkError(err: unknown): boolean {
  if (!err) return false;
  const obj = err as { name?: string; status?: number; code?: string; message?: string };
  const status = typeof obj.status === 'number' ? obj.status : undefined;
  if (status === 502 || status === 503 || status === 504 || status === 0) return true;
  const name = String(obj.name || '');
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  const msg = String(obj.message || err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted') ||
    msg.includes('project is paused') ||
    msg.includes('service unavailable')
  );
}

export function markSupabaseUnavailable(reason: string): void {
  if (!runtimeUnavailable) {
    runtimeUnavailable = true;
    runtimeFallbackReason = reason;
    console.warn(`[supabase] Project unreachable/paused — falling back to Local Demo Mode: ${reason}`);
    for (const cb of modeListeners) {
      try {
        cb('demo', reason);
      } catch {
        // ignore listener errors
      }
    }
  }
}

export function markSupabaseHealthy(): void {
  if (runtimeUnavailable) {
    runtimeUnavailable = false;
    runtimeFallbackReason = undefined;
    for (const cb of modeListeners) {
      try {
        cb('supabase');
      } catch {
        // ignore listener errors
      }
    }
  }
}

export function getEffectiveDataMode(): 'supabase' | 'demo' {
  if (!client || runtimeUnavailable) return 'demo';
  return 'supabase';
}

export function getFallbackReason(): string | undefined {
  return runtimeFallbackReason;
}

export function subscribeDataModeChange(listener: ModeListener): () => void {
  modeListeners.add(listener);
  return () => {
    modeListeners.delete(listener);
  };
}

/**
 * Wraps any Supabase promise/thenable with an explicit timeout (`8s` default).
 * Marks Supabase as temporarily unavailable if the project is paused or times out.
 */
export async function withSupabaseTimeout<T>(
  operation: PromiseLike<T>,
  ms: number = SUPABASE_TIMEOUT_MS,
  label = 'supabase-request'
): Promise<T> {
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error(`Request timed out after ${ms}ms (${label})`));
    }, ms);
  });

  try {
    const result = await Promise.race([Promise.resolve(operation), timeoutPromise]);
    return result;
  } catch (err) {
    if (isPausedOrNetworkError(err)) {
      markSupabaseUnavailable(String((err as Error)?.message || err));
    }
    throw err;
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
  }
}

/**
 * Custom fetch wrapper enforcing an 8s abort timeout on every Supabase REST/Auth/Storage call
 * and automatically triggering Local Demo Mode fallback on 502/503/504 or network failures.
 */
const supabaseFetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = window.setTimeout(() => {
    controller.abort();
  }, SUPABASE_TIMEOUT_MS);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      markSupabaseUnavailable(`HTTP ${response.status} (project may be paused)`);
    } else if (response.ok) {
      markSupabaseHealthy();
    }
    return response;
  } catch (err) {
    if (isPausedOrNetworkError(err)) {
      markSupabaseUnavailable(String((err as Error)?.message || 'Network unavailable'));
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

const configCheck = inspectSupabaseConfig();
if (configCheck.keyFormat === 'secret-rejected') {
  console.warn('[supabase]', configCheck.error);
}

export const isSupabaseConfigured: boolean = configCheck.configured;

let client: SupabaseClient | null = null;
if (isSupabaseConfigured) {
  try {
    client = createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: supabaseFetchWithTimeout,
      },
    });
  } catch (err) {
    console.warn('[supabase] Failed to initialize client; falling back to local demo mode:', err);
    client = null;
  }
}

export const supabase: SupabaseClient | null = client;
export const DATA_MODE: 'supabase' | 'demo' = client ? 'supabase' : 'demo';

// --- Database row contracts aligned with JagrikONE Postgres / PostGIS schema ---

export interface DbPublicCommunityReportRow {
  id: string;
  bundle_id?: string | null;
  bundle_key?: string | null;
  scam_type: string;
  contact_method: string;
  what_was_asked?: string | null;
  redacted_summary?: string | null;
  loss_range?: string | null;
  coarse_area?: string | null;
  city?: string | null;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
  window_label?: string | null;
  independent_reports?: number | null;
  accumulated_reports?: number | null;
  window_started_at?: string | null;
  dispatch_at?: string | null;
  dispatch_status?: 'accumulating' | 'dispatched' | null;
  dispatched_at?: string | null;
  target_authority?: string | null;
  routed_authority?: string | null;
  reported_identifier?: string | null;
  number_or_handle?: string | null;
  verification?: string | null;
  severity?: string | null;
  severity_reason?: string | null;
  evidence_count?: number | null;
  created_at?: string | null;
}

export interface DbProfileRow {
  id: string;
  display_name?: string | null;
  coarse_area?: string | null;
  pincode?: string | null;
  preferred_lang?: string | null;
  theme?: 'dark' | 'light' | null;
  onboarding_completed?: boolean | null;
  senior_mode?: boolean | null;
  voice_input_enabled?: boolean | null;
  jagrik_points?: number | null;
  daily_counts?: Record<string, Record<string, number>> | null;
  badges_stats?: Record<string, number> | null;
  course_progress?: {
    watchedIds?: string[];
    completedIds?: string[];
    rewardedIds?: string[];
    graduateBonusAwarded?: boolean;
  } | null;
  share_to_community?: boolean | null;
  opt_in_public_badge?: boolean | null;
  notifications?: {
    localAlerts?: boolean;
    ladderReminders?: boolean;
    quietHours?: boolean;
  } | null;
  updated_at?: string | null;
}
