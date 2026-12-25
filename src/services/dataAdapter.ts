import type { Session, User } from '@supabase/supabase-js';
import {
  DATA_MODE,
  getEffectiveDataMode,
  isPausedOrNetworkError,
  isSupabaseConfigured,
  markSupabaseUnavailable,
  supabase,
  withSupabaseTimeout,
  type DbProfileRow,
  type DbPublicCommunityReportRow,
} from '../lib/supabase';
import type {
  AuthorityRoute,
  CaseStatus,
  CommunityReport,
  ContactMethod,
  CyberCase,
  DisputeRecord,
  EvidenceItem,
  Profile,
  ScamCategory,
  SeverityLevel,
  VerificationLevel,
} from '../lib/supabaseSchema';
import { INITIAL_PROFILE } from '../data/seedData';
import { AUTHORITY_ROUTES } from '../data/authorityRoutes';
import { normalizeIdentifier, TWENTY_FOUR_HOURS_MS } from '../lib/dispatch';
import { MAX_EVIDENCE_FILES_PER_CASE, MAX_RAW_IMAGE_BYTES } from '../lib/imageUtils';

// --- Free-Tier Egress & Cache Constants ---
const COMMUNITY_CACHE_TTL_MS = 30 * 1000; // 30s stale cache before re-fetching identical queries
const AUTHORITY_ROUTES_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h cache for static authority routes
const AUTHORITY_ROUTES_STORAGE_KEY = 'jagrikone_authority_routes_v1';
const PUBLIC_QUERY_LIMIT = 50; // Strict Free-Tier egress cap
const PRIVATE_CASE_LIMIT = 50;

// --- Explicit Column Projections (NEVER select('*')) ---
const PROFILE_COLUMNS = [
  'id',
  'display_name',
  'coarse_area',
  'pincode',
  'preferred_lang',
  'theme',
  'onboarding_completed',
  'senior_mode',
  'voice_input_enabled',
  'jagrik_points',
  'daily_counts',
  'badges_stats',
  'course_progress',
  'share_to_community',
  'opt_in_public_badge',
  'notifications',
  'updated_at',
].join(', ');

const PUBLIC_COMMUNITY_COLUMNS = [
  'id',
  'bundle_id',
  'bundle_key',
  'scam_type',
  'contact_method',
  'what_was_asked',
  'redacted_summary',
  'loss_range',
  'coarse_area',
  'city',
  'pincode',
  'lat',
  'lng',
  'window_label',
  'independent_reports',
  'accumulated_reports',
  'window_started_at',
  'dispatch_at',
  'dispatch_status',
  'dispatched_at',
  'target_authority',
  'routed_authority',
  'reported_identifier',
  'number_or_handle',
  'verification',
  'severity',
  'severity_reason',
  'evidence_count',
  'created_at',
].join(', ');

const CASE_COLUMNS_BASE = [
  'id',
  'title',
  'category',
  'contact_method',
  'description_en',
  'summary',
  'severity',
  'severity_reason',
  'status',
  'money_lost',
  'loss_range',
  'when_happened',
  'shared_credentials',
  'vulnerable_affected',
  'recommended_route_id',
  'acknowledgement_number',
  'filed_at',
  'share_to_community',
  'draft_text',
  'original_description',
  'original_language',
  'translation_confirmed',
  'coarse_area',
  'city',
  'pincode',
  'lat',
  'lng',
  'stages',
].join(', ');

const CASE_COLUMNS_WITH_BANK = `${CASE_COLUMNS_BASE}, affected_bank`;
const CASE_EVENT_COLUMNS = 'id, case_id, day_label, title, detail, created_at, event_type';
const EVIDENCE_COLUMNS =
  'id, case_id, label, type, redacted_preview, size_bytes, uploaded_at, storage_path, note';
const AUTHORITY_ROUTE_COLUMNS =
  'id, name, short_name, url, description, when_to_use, helpline, priority, last_verified';

// --- Client-Side Caches (30s Community Reports + 24h Authority Routes) ---
interface CommunityCacheEntry {
  reports: CommunityReport[];
  source: 'supabase' | 'demo';
  fetchedAt: number;
}
const communityCache = new Map<string, CommunityCacheEntry>();
let authorityRoutesMemCache: { routes: AuthorityRoute[]; fetchedAt: number } | null = null;

export function invalidateCommunityCache(): void {
  communityCache.clear();
}

function buildCommunityCacheKey(params: {
  userLat?: number | null;
  userLng?: number | null;
  radiusMeters?: number | null;
}): string {
  const lat =
    typeof params.userLat === 'number' && Number.isFinite(params.userLat)
      ? params.userLat.toFixed(3)
      : 'none';
  const lng =
    typeof params.userLng === 'number' && Number.isFinite(params.userLng)
      ? params.userLng.toFixed(3)
      : 'none';
  const rad = params.radiusMeters === 500 && lat !== 'none' ? '500' : 'all';
  return `${rad}:${lat}:${lng}`;
}

/**
 * Course progress mirror (kept structurally identical to useJagrikStore.CourseProgress
 * to avoid circular imports).
 */
export interface AdapterCourseProgress {
  watchedIds: string[];
  completedIds: string[];
  rewardedIds: string[];
  graduateBonusAwarded: boolean;
}

export interface AdapterAuthUser {
  id: string;
  email?: string;
  provider?: string;
  displayName?: string;
  coarseArea?: string;
}

/**
 * Friendly error formatter for Supabase Free-Tier SMTP limits & paused/network states.
 */
export function formatAuthError(err: unknown): string {
  const obj = err as { code?: string; status?: number; message?: string };
  const code = String(obj?.code || '').toLowerCase();
  const status = typeof obj?.status === 'number' ? obj.status : 0;
  const raw = String(obj?.message || err || '').trim();
  const lower = raw.toLowerCase();

  if (
    code === 'over_email_send_rate_limit' ||
    status === 429 ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email rate limit') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Email limit reached temporarily — please try Email + Password or wait a few minutes.';
  }

  if (isPausedOrNetworkError(err)) {
    return 'Cloud service is temporarily unreachable or paused — you can continue right away in Local Demo Mode or as Guest.';
  }

  return raw || 'Unable to complete the request right now. Please try again.';
}

/**
 * Rounds coordinates to 3 decimal places (~111m coarse precision) before any
 * public community write or bundle aggregation.
 */
export function roundCoord3(value?: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

/**
 * Guards against accidentally storing base64 image payloads inside Postgres text columns.
 */
function stripInlineDataUrls(input: string): string {
  if (!input) return '';
  return input.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '[image omitted]');
}

/**
 * Strips secrets (OTP/PIN/card numbers), emails, Aadhaar/PAN-like tokens, inline base64
 * images, and raw phone numbers before inserting text into public community tables.
 */
export function stripPiiForCommunity(input: string): string {
  if (!input) return '';
  return stripInlineDataUrls(input)
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[card redacted]')
    .replace(
      /\b(otp|pin|cvv|passcode|password|mpin)\s*(?:is|:|=|-)?\s*\d{4,8}\b/gi,
      '$1 [redacted]'
    )
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email redacted]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[pan redacted]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[id redacted]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, '[phone redacted]')
    .trim();
}

/**
 * Computes a deterministic bundle key matching active 24h accumulation windows
 * by scam type + area/pincode (or normalized identifier when present).
 */
export function buildBundleKey(params: {
  scamType: string;
  coarseArea?: string;
  pincode?: string;
  identifier?: string;
}): string {
  const cleanType = params.scamType.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const normId = normalizeIdentifier(params.identifier);
  if (normId && normId.length >= 6) {
    return `${cleanType}::id:${normId.slice(0, 32)}`;
  }
  const cleanPin = (params.pincode || '').trim();
  if (cleanPin && cleanPin !== '000000') {
    return `${cleanType}::pin:${cleanPin}`;
  }
  const cleanArea = (params.coarseArea || 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${cleanType}::area:${cleanArea || 'unknown'}`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || `evidence-${Date.now()}.webp`;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; ext: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1] || 'image/webp';
  const base64 = match[2];
  try {
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';
    return { blob: new Blob([bytes], { type: mimeType }), mimeType, ext };
  } catch {
    return null;
  }
}

/**
 * Maps a public community row to the UI model.
 * No pg_cron dependency: any bundle with `dispatch_at <= Date.now()` flips cleanly
 * to `'dispatched'` directly on the client.
 */
function mapPublicRowToReport(row: DbPublicCommunityReportRow): CommunityReport {
  const now = Date.now();
  const createdIso = row.created_at || new Date(now).toISOString();
  const startIso = row.window_started_at || createdIso;
  const startMs = Number.isFinite(Date.parse(startIso)) ? Date.parse(startIso) : now;
  const dispatchIso = row.dispatch_at || new Date(startMs + TWENTY_FOUR_HOURS_MS).toISOString();
  const dispatchMs = Number.isFinite(Date.parse(dispatchIso))
    ? Date.parse(dispatchIso)
    : startMs + TWENTY_FOUR_HOURS_MS;
  const isDispatched = row.dispatch_status === 'dispatched' || now >= dispatchMs;
  const count = Math.max(1, Number(row.accumulated_reports ?? row.independent_reports ?? 1));

  const rawVerification = row.verification as VerificationLevel | undefined;
  const resolvedVerification: VerificationLevel =
    rawVerification === 'Officially confirmed incident'
      ? rawVerification
      : isDispatched
      ? 'Dispatched to authority'
      : rawVerification || 'Accumulating 24h bundle';

  return {
    id: row.id,
    scamType: (row.scam_type as ScamCategory) || 'Other / Unsure',
    contactMethod: (row.contact_method as ContactMethod) || 'SMS',
    whatWasAsked: stripInlineDataUrls(
      row.what_was_asked || row.redacted_summary || 'Reported suspicious pattern.'
    ),
    redactedSummary: row.redacted_summary
      ? stripInlineDataUrls(row.redacted_summary)
      : row.what_was_asked
      ? stripInlineDataUrls(row.what_was_asked)
      : undefined,
    lossRange: row.loss_range || 'No loss (prevented)',
    coarseArea: row.coarse_area || 'Unspecified area',
    city: row.city || undefined,
    pincode: row.pincode || '000000',
    lat: typeof row.lat === 'number' ? row.lat : undefined,
    lng: typeof row.lng === 'number' ? row.lng : undefined,
    windowLabel: row.window_label || (isDispatched ? 'Dispatched (24h closed)' : 'Last 24 hours'),
    independentReports: count,
    accumulatedReports: count,
    windowStartedAt: new Date(startMs).toISOString(),
    dispatchAt: new Date(dispatchMs).toISOString(),
    dispatchStatus: isDispatched ? 'dispatched' : 'accumulating',
    dispatchedAt: isDispatched ? row.dispatched_at || new Date(dispatchMs).toISOString() : undefined,
    targetAuthority: row.target_authority || 'Chakshu',
    routedAuthority: row.routed_authority || row.target_authority || 'Chakshu',
    reportedIdentifier: row.reported_identifier || undefined,
    numberOrHandle: row.number_or_handle || row.reported_identifier || undefined,
    verification: resolvedVerification,
    severity: (row.severity as SeverityLevel) || undefined,
    severityReason: row.severity_reason || undefined,
    evidenceCount: typeof row.evidence_count === 'number' ? row.evidence_count : 0,
    isIllustrative: false,
    createdAt: createdIso,
  };
}

// -----------------------------------------------------------------------------
// Health & Mode
// -----------------------------------------------------------------------------

export async function checkDatabaseHealth(): Promise<{
  status: 'live' | 'fallback';
  mode: 'supabase' | 'demo';
  reason?: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      status: 'fallback',
      mode: 'demo',
      reason: 'Supabase env vars not configured (localStorage demo mode active)',
    };
  }
  try {
    const { error } = await withSupabaseTimeout(
      supabase.from('public_community_reports').select('id', { head: true, count: 'exact' }),
      8000,
      'health-check'
    );
    if (error) {
      if (isPausedOrNetworkError(error)) {
        markSupabaseUnavailable(error.message);
      }
      console.warn('[dataAdapter] Supabase health check failed:', error.message);
      return { status: 'fallback', mode: 'demo', reason: error.message };
    }
    return { status: 'live', mode: 'supabase' };
  } catch (err: any) {
    const msg = String(err?.message || err);
    console.warn('[dataAdapter] Supabase health check exception:', msg);
    return { status: 'fallback', mode: 'demo', reason: msg };
  }
}

export function getDataMode(): 'supabase' | 'demo' {
  return getEffectiveDataMode();
}

// -----------------------------------------------------------------------------
// 24-Hour Cached Static Reference Table: `authority_routes`
// -----------------------------------------------------------------------------

export async function fetchAuthorityRoutes(opts?: {
  force?: boolean;
}): Promise<AuthorityRoute[]> {
  const now = Date.now();
  if (
    !opts?.force &&
    authorityRoutesMemCache &&
    now - authorityRoutesMemCache.fetchedAt < AUTHORITY_ROUTES_CACHE_TTL_MS
  ) {
    return authorityRoutesMemCache.routes;
  }

  if (!opts?.force) {
    try {
      const raw = window.localStorage.getItem(AUTHORITY_ROUTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { routes?: AuthorityRoute[]; fetchedAt?: number };
        if (
          Array.isArray(parsed.routes) &&
          parsed.routes.length > 0 &&
          typeof parsed.fetchedAt === 'number' &&
          now - parsed.fetchedAt < AUTHORITY_ROUTES_CACHE_TTL_MS
        ) {
          authorityRoutesMemCache = { routes: parsed.routes, fetchedAt: parsed.fetchedAt };
          return parsed.routes;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  if (!supabase || getEffectiveDataMode() === 'demo') {
    authorityRoutesMemCache = { routes: AUTHORITY_ROUTES, fetchedAt: now };
    return AUTHORITY_ROUTES;
  }

  try {
    const { data, error } = await withSupabaseTimeout(
      supabase
        .from('authority_routes')
        .select(AUTHORITY_ROUTE_COLUMNS)
        .limit(PUBLIC_QUERY_LIMIT),
      8000,
      'authority_routes'
    );
    if (error || !Array.isArray(data) || data.length === 0) {
      authorityRoutesMemCache = { routes: AUTHORITY_ROUTES, fetchedAt: now };
      return AUTHORITY_ROUTES;
    }

    // Merge remote last_verified/helpline metadata cleanly with bundled routes
    const merged: AuthorityRoute[] = AUTHORITY_ROUTES.map((local) => {
      const match = (data as any[]).find((r) => r.id === local.id);
      if (!match) return local;
      return {
        ...local,
        ...(match.name ? { primaryAuthority: String(match.name) } : {}),
        ...(match.url ? { portalUrl: String(match.url) } : {}),
        ...(match.helpline ? { helpline: String(match.helpline) } : {}),
      };
    });

    authorityRoutesMemCache = { routes: merged, fetchedAt: now };
    try {
      window.localStorage.setItem(
        AUTHORITY_ROUTES_STORAGE_KEY,
        JSON.stringify({ routes: merged, fetchedAt: now })
      );
    } catch {
      // ignore quota errors
    }
    return merged;
  } catch {
    authorityRoutesMemCache = { routes: AUTHORITY_ROUTES, fetchedAt: now };
    return AUTHORITY_ROUTES;
  }
}

// -----------------------------------------------------------------------------
// Auth & Profile Helpers (Optional Supabase Auth — SMTP Rate Limit Safe)
// -----------------------------------------------------------------------------

function mapAuthUser(user: User | null | undefined): AdapterAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const displayName =
    typeof meta.display_name === 'string' && meta.display_name.trim()
      ? meta.display_name.trim()
      : typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : typeof meta.name === 'string' && meta.name.trim()
      ? meta.name.trim()
      : undefined;
  const coarseArea =
    typeof meta.coarse_area === 'string' && meta.coarse_area.trim()
      ? meta.coarse_area.trim()
      : undefined;
  return {
    id: user.id,
    email: user.email,
    provider: user.app_metadata?.provider || 'email',
    displayName,
    coarseArea,
  };
}

export async function getCurrentAuthSession(): Promise<{
  session: Session | null;
  user: AdapterAuthUser | null;
}> {
  if (!supabase) return { session: null, user: null };
  try {
    const { data, error } = await withSupabaseTimeout(
      supabase.auth.getSession(),
      8000,
      'getSession'
    );
    if (error) {
      console.warn('[dataAdapter] getSession error:', error.message);
      return { session: null, user: null };
    }
    return { session: data.session, user: mapAuthUser(data.session?.user) };
  } catch {
    return { session: null, user: null };
  }
}

export function onAuthChange(callback: (user: AdapterAuthUser | null) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(mapAuthUser(session?.user));
  });
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function signInWithEmailOtp(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  try {
    const { error } = await withSupabaseTimeout(
      supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { emailRedirectTo: window.location.origin },
      }),
      8000,
      'signInWithOtp'
    );
    if (error) return { ok: false, error: formatAuthError(error) };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function signInWithGoogle(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  try {
    const { error } = await withSupabaseTimeout(
      supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      }),
      8000,
      'signInWithOAuth'
    );
    if (error) return { ok: false, error: formatAuthError(error) };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<{ ok: boolean; user?: AdapterAuthUser | null; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: 'Enter your password (at least 6 characters).' };
  }
  try {
    const { data, error } = await withSupabaseTimeout(
      supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      }),
      8000,
      'signInWithPassword'
    );
    if (error) return { ok: false, error: formatAuthError(error) };
    const mapped = mapAuthUser(data.user);
    return { ok: true, user: mapped };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function signUpWithPassword(params: {
  email: string;
  password: string;
  fullName: string;
  coarseArea?: string;
}): Promise<{
  ok: boolean;
  needsEmailConfirm?: boolean;
  user?: AdapterAuthUser | null;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const cleanEmail = params.email.trim();
  const cleanName = params.fullName.trim();
  const cleanArea = (params.coarseArea || '').trim();
  if (!cleanName) {
    return { ok: false, error: 'Enter your name or alias.' };
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!params.password || params.password.length < 8) {
    return { ok: false, error: 'Use a password with at least 8 characters.' };
  }
  try {
    const { data, error } = await withSupabaseTimeout(
      supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            display_name: cleanName,
            full_name: cleanName,
            ...(cleanArea ? { coarse_area: cleanArea } : {}),
          },
        },
      }),
      8000,
      'signUp'
    );
    if (error) return { ok: false, error: formatAuthError(error) };
    const mapped = mapAuthUser(data.user);
    const needsEmailConfirm = !data.session;
    if (data.session && mapped?.id) {
      await withSupabaseTimeout(
        supabase.from('profiles').upsert(
          {
            id: mapped.id,
            display_name: cleanName,
            ...(cleanArea ? { coarse_area: cleanArea } : {}),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        ),
        8000,
        'upsert-profile-signup'
      ).catch(() => {});
    }
    return { ok: true, needsEmailConfirm, user: mapped };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function resetPasswordForEmail(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  try {
    const { error } = await withSupabaseTimeout(
      supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      }),
      8000,
      'resetPasswordForEmail'
    );
    if (error) return { ok: false, error: formatAuthError(error) };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    await withSupabaseTimeout(supabase.auth.signOut(), 8000, 'signOut');
  } catch (err) {
    console.warn('[dataAdapter] signOut error:', err);
  }
}

export async function fetchProfileFromSupabase(
  userId: string
): Promise<{ profilePatch: Partial<Profile>; courseProgress?: AdapterCourseProgress } | null> {
  if (!supabase || !userId || getEffectiveDataMode() === 'demo') return null;
  try {
    const { data, error } = await withSupabaseTimeout(
      supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
      8000,
      'fetchProfile'
    );

    if (error || !data) {
      if (error) console.warn('[dataAdapter] fetchProfile error:', error.message);
      return null;
    }

    const row = data as unknown as DbProfileRow;
    const rawStats = row.badges_stats || {};
    const stats: Profile['stats'] = {
      ...INITIAL_PROFILE.stats,
      checksCompleted: Number(rawStats.checksCompleted ?? INITIAL_PROFILE.stats.checksCompleted),
      reportsPrepared: Number(rawStats.reportsPrepared ?? INITIAL_PROFILE.stats.reportsPrepared),
      evidenceUploaded: Number(rawStats.evidenceUploaded ?? INITIAL_PROFILE.stats.evidenceUploaded),
      corroborationsMade: Number(
        rawStats.corroborationsMade ?? INITIAL_PROFILE.stats.corroborationsMade
      ),
      quizzesPassed: Number(rawStats.quizzesPassed ?? INITIAL_PROFILE.stats.quizzesPassed),
      courseLessonsCompleted: Number(
        rawStats.courseLessonsCompleted ?? row.course_progress?.completedIds?.length ?? 0
      ),
      sharesCompleted: Number(rawStats.sharesCompleted ?? INITIAL_PROFILE.stats.sharesCompleted),
      followUpsRecorded: Number(
        rawStats.followUpsRecorded ?? INITIAL_PROFILE.stats.followUpsRecorded
      ),
      familyAlertsSent: Number(rawStats.familyAlertsSent ?? INITIAL_PROFILE.stats.familyAlertsSent),
    };

    const profilePatch: Partial<Profile> = {
      id: row.id,
      ...(row.display_name ? { alias: row.display_name } : {}),
      ...(row.coarse_area ? { coarseArea: row.coarse_area } : {}),
      ...(row.pincode ? { pincode: row.pincode } : {}),
      ...(row.preferred_lang ? { languageCode: row.preferred_lang } : {}),
      ...(row.theme === 'light' || row.theme === 'dark' ? { theme: row.theme } : {}),
      ...(typeof row.onboarding_completed === 'boolean'
        ? { onboardingCompleted: row.onboarding_completed }
        : {}),
      ...(typeof row.senior_mode === 'boolean' ? { seniorMode: row.senior_mode } : {}),
      ...(typeof row.voice_input_enabled === 'boolean'
        ? { voiceInputEnabled: row.voice_input_enabled }
        : {}),
      ...(typeof row.jagrik_points === 'number' ? { points: row.jagrik_points } : {}),
      ...(row.daily_counts ? { dailyCounts: row.daily_counts } : {}),
      stats,
      ...(row.notifications
        ? {
            notifications: {
              localAlerts: Boolean(row.notifications.localAlerts ?? true),
              ladderReminders: Boolean(row.notifications.ladderReminders ?? true),
              quietHours: Boolean(row.notifications.quietHours ?? false),
            },
          }
        : {}),
      privacy: {
        optInCommunityShare:
          typeof row.share_to_community === 'boolean' ? row.share_to_community : true,
        optInPublicBadge: Boolean(row.opt_in_public_badge ?? false),
      },
    };

    const courseProgress: AdapterCourseProgress | undefined = row.course_progress
      ? {
          watchedIds: Array.isArray(row.course_progress.watchedIds)
            ? row.course_progress.watchedIds
            : [],
          completedIds: Array.isArray(row.course_progress.completedIds)
            ? row.course_progress.completedIds
            : [],
          rewardedIds: Array.isArray(row.course_progress.rewardedIds)
            ? row.course_progress.rewardedIds
            : [],
          graduateBonusAwarded: Boolean(row.course_progress.graduateBonusAwarded),
        }
      : undefined;

    return { profilePatch, courseProgress };
  } catch (err) {
    console.warn('[dataAdapter] fetchProfile exception:', err);
    return null;
  }
}

/**
 * Serializes a Profile + CourseProgress into its Postgres row shape so the caller
 * can diff against the last-synced snapshot and send ONLY changed fields.
 */
export function serializeProfileRow(
  profile: Profile,
  courseProgress: AdapterCourseProgress
): Omit<DbProfileRow, 'id' | 'updated_at'> {
  return {
    display_name: profile.alias,
    coarse_area: profile.coarseArea,
    pincode: profile.pincode,
    preferred_lang: profile.languageCode,
    theme: profile.theme || 'dark',
    onboarding_completed: Boolean(profile.onboardingCompleted),
    senior_mode: profile.seniorMode,
    voice_input_enabled: profile.voiceInputEnabled,
    jagrik_points: profile.points,
    daily_counts: profile.dailyCounts,
    // Includes all 11 badge counters including CG (`courseLessonsCompleted`)
    badges_stats: profile.stats,
    course_progress: courseProgress,
    share_to_community: profile.privacy.optInCommunityShare,
    opt_in_public_badge: profile.privacy.optInPublicBadge,
    notifications: profile.notifications,
  };
}

export async function syncProfileToSupabase(params: {
  userId: string;
  profile: Profile;
  courseProgress: AdapterCourseProgress;
  changedFields?: Partial<Omit<DbProfileRow, 'id' | 'updated_at'>>;
}): Promise<boolean> {
  if (!supabase || !params.userId || getEffectiveDataMode() === 'demo') return false;
  try {
    const payload = params.changedFields
      ? params.changedFields
      : serializeProfileRow(params.profile, params.courseProgress);

    if (Object.keys(payload).length === 0) {
      return true;
    }

    const { error } = await withSupabaseTimeout(
      supabase.from('profiles').upsert(
        {
          id: params.userId,
          ...payload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      ),
      8000,
      'syncProfile'
    );
    if (error) {
      console.warn('[dataAdapter] syncProfile error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[dataAdapter] syncProfile exception:', err);
    return false;
  }
}

// -----------------------------------------------------------------------------
// Public Community Reads (STRICTLY explicit columns + .limit(50) + 30s stale cache)
// No Realtime WebSocket channels opened on Free Tier.
// -----------------------------------------------------------------------------

export async function fetchCommunityReports(params: {
  userLat?: number | null;
  userLng?: number | null;
  radiusMeters?: number | null;
  fallbackReports: CommunityReport[];
  force?: boolean;
}): Promise<{ reports: CommunityReport[]; source: 'supabase' | 'demo'; fromCache?: boolean }> {
  if (!supabase || getEffectiveDataMode() === 'demo') {
    return { reports: params.fallbackReports, source: 'demo' };
  }

  const cacheKey = buildCommunityCacheKey(params);
  const now = Date.now();
  if (!params.force) {
    const cached = communityCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < COMMUNITY_CACHE_TTL_MS) {
      // Re-apply client-side 24h auto-dispatch check without hitting the DB
      return {
        reports: cached.reports.map((r) => {
          if (r.dispatchStatus === 'dispatched') return r;
          const ms = Date.parse(r.dispatchAt);
          if (Number.isFinite(ms) && now >= ms) {
            return {
              ...r,
              dispatchStatus: 'dispatched' as const,
              dispatchedAt: r.dispatchedAt || new Date(ms).toISOString(),
              verification:
                r.verification === 'Officially confirmed incident'
                  ? r.verification
                  : ('Dispatched to authority' as const),
            };
          }
          return r;
        }),
        source: cached.source,
        fromCache: true,
      };
    }
  }

  const hasCoords =
    typeof params.userLat === 'number' &&
    Number.isFinite(params.userLat) &&
    typeof params.userLng === 'number' &&
    Number.isFinite(params.userLng);

  const radius = params.radiusMeters === 500 && hasCoords ? 500 : null;

  try {
    // 1) Try RPC get_nearby_reports(user_lat, user_lng, radius_meters), capped at 50 rows
    const { data: rpcData, error: rpcErr } = await withSupabaseTimeout(
      supabase.rpc('get_nearby_reports', {
        user_lat: hasCoords ? params.userLat : null,
        user_lng: hasCoords ? params.userLng : null,
        radius_meters: radius,
      }),
      8000,
      'get_nearby_reports'
    );

    if (!rpcErr && Array.isArray(rpcData)) {
      const capped = (rpcData as DbPublicCommunityReportRow[])
        .slice(0, PUBLIC_QUERY_LIMIT)
        .map(mapPublicRowToReport);
      communityCache.set(cacheKey, { reports: capped, source: 'supabase', fetchedAt: Date.now() });
      return { reports: capped, source: 'supabase' };
    }

    if (rpcErr) {
      console.warn('[dataAdapter] get_nearby_reports RPC fallback to view:', rpcErr.message);
    }

    // 2) Safe fallback: explicit columns from public sanitized view ONLY, .limit(50)
    const { data: viewData, error: viewErr } = await withSupabaseTimeout(
      supabase
        .from('public_community_reports')
        .select(PUBLIC_COMMUNITY_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(PUBLIC_QUERY_LIMIT),
      8000,
      'public_community_reports'
    );

    if (viewErr || !Array.isArray(viewData)) {
      if (viewErr) console.warn('[dataAdapter] public_community_reports read error:', viewErr.message);
      return { reports: params.fallbackReports, source: 'demo' };
    }

    const mapped = (viewData as unknown as DbPublicCommunityReportRow[]).map(mapPublicRowToReport);
    communityCache.set(cacheKey, { reports: mapped, source: 'supabase', fetchedAt: Date.now() });
    return { reports: mapped, source: 'supabase' };
  } catch (err) {
    console.warn('[dataAdapter] fetchCommunityReports exception:', err);
    return { reports: params.fallbackReports, source: 'demo' };
  }
}

// -----------------------------------------------------------------------------
// Private Evidence Storage (`evidence-private` bucket, owner signed URLs only)
// NEVER stores base64 image data URLs in Postgres columns.
// -----------------------------------------------------------------------------

export async function getEvidenceSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!supabase || !storagePath || getEffectiveDataMode() === 'demo') return null;
  try {
    const { data, error } = await withSupabaseTimeout(
      supabase.storage.from('evidence-private').createSignedUrl(storagePath, expiresInSeconds),
      8000,
      'createSignedUrl'
    );
    if (error || !data?.signedUrl) {
      if (error) console.warn('[dataAdapter] signed URL error:', error.message);
      return null;
    }
    return data.signedUrl;
  } catch (err) {
    console.warn('[dataAdapter] signed URL exception:', err);
    return null;
  }
}

export async function uploadEvidenceRecord(params: {
  userId: string;
  caseId: string;
  item: EvidenceItem;
}): Promise<{ synced: boolean; storagePath?: string; error?: string }> {
  if (!supabase || !params.userId || getEffectiveDataMode() === 'demo') return { synced: false };

  const { userId, caseId, item } = params;
  let storagePath: string | undefined;
  let mimeType = 'image/webp';
  let sizeBytes = item.sizeBytes ?? 0;

  try {
    if (item.dataUrl && item.dataUrl.startsWith('data:')) {
      const converted = dataUrlToBlob(item.dataUrl);
      if (converted) {
        if (converted.blob.size > MAX_RAW_IMAGE_BYTES) {
          return { synced: false, error: 'Image exceeds 2 MB limit.' };
        }
        mimeType = converted.mimeType;
        sizeBytes = converted.blob.size;
        const safeName = sanitizeFileName(`${item.id}-${item.label}.${converted.ext}`);
        storagePath = `${userId}/${caseId}/${safeName}`;
        const { error: uploadErr } = await withSupabaseTimeout(
          supabase.storage.from('evidence-private').upload(storagePath, converted.blob, {
            contentType: mimeType,
            upsert: true,
          }),
          8000,
          'evidence-upload'
        );
        if (uploadErr) {
          console.warn('[dataAdapter] evidence-private upload error:', uploadErr.message);
          storagePath = undefined;
        }
      }
    }

    // Strictly metadata only — NEVER write base64 dataUrl into Postgres!
    const { error: rowErr } = await withSupabaseTimeout(
      supabase.from('evidence').insert({
        id: item.id,
        user_id: userId,
        case_id: caseId,
        label: stripInlineDataUrls(item.label),
        type: item.type,
        storage_path: storagePath || null,
        mime_type: mimeType,
        size_bytes: sizeBytes || null,
        redacted_preview: Boolean(item.redactedPreview),
        note: item.note ? stripInlineDataUrls(item.note) : null,
        uploaded_at: item.uploadedAt,
      }),
      8000,
      'evidence-insert'
    );

    if (rowErr) {
      console.warn('[dataAdapter] evidence metadata insert error:', rowErr.message);
      return { synced: false, storagePath };
    }

    await withSupabaseTimeout(
      supabase.from('case_events').insert({
        case_id: caseId,
        user_id: userId,
        day_label: 'Today',
        title: 'Evidence added to vault',
        detail: `${stripInlineDataUrls(item.label)} (${item.redactedPreview ? 'redacted preview' : 'original'}).`,
        event_type: 'evidence',
      }),
      8000,
      'case-event-evidence'
    ).catch(() => {});

    return { synced: true, storagePath };
  } catch (err) {
    console.warn('[dataAdapter] uploadEvidenceRecord exception:', err);
    return { synced: false };
  }
}

export async function deleteEvidenceRecord(params: {
  userId: string;
  evidenceId: string;
  storagePath?: string;
}): Promise<boolean> {
  if (!supabase || !params.userId || getEffectiveDataMode() === 'demo') return false;
  try {
    if (params.storagePath) {
      await withSupabaseTimeout(
        supabase.storage.from('evidence-private').remove([params.storagePath]),
        8000,
        'evidence-remove'
      ).catch(() => {});
    }
    const { error } = await withSupabaseTimeout(
      supabase.from('evidence').delete().eq('id', params.evidenceId).eq('user_id', params.userId),
      8000,
      'evidence-delete'
    );
    if (error) {
      console.warn('[dataAdapter] deleteEvidence error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[dataAdapter] deleteEvidence exception:', err);
    return false;
  }
}

// -----------------------------------------------------------------------------
// Private Case Read & New Report Submission (explicit columns + strict caps)
// -----------------------------------------------------------------------------

export async function fetchUserCasesFromSupabase(userId: string): Promise<CyberCase[] | null> {
  if (!supabase || !userId || getEffectiveDataMode() === 'demo') return null;
  try {
    let { data: caseRows, error } = await withSupabaseTimeout(
      supabase
        .from('cases')
        .select(CASE_COLUMNS_WITH_BANK)
        .eq('user_id', userId)
        .order('filed_at', { ascending: false })
        .limit(PRIVATE_CASE_LIMIT),
      8000,
      'fetchUserCases'
    );

    // Graceful retry if affected_bank column isn't present on remote DB yet
    if (error && /affected_bank/i.test(error.message)) {
      const retry = await withSupabaseTimeout(
        supabase
          .from('cases')
          .select(CASE_COLUMNS_BASE)
          .eq('user_id', userId)
          .order('filed_at', { ascending: false })
          .limit(PRIVATE_CASE_LIMIT),
        8000,
        'fetchUserCases-retry'
      );
      caseRows = retry.data as any;
      error = retry.error;
    }

    if (error || !Array.isArray(caseRows) || caseRows.length === 0) {
      if (error) console.warn('[dataAdapter] fetchUserCases error:', error.message);
      return null;
    }

    const caseIds = (caseRows as any[]).map((c) => c.id);
    const [{ data: eventRows }, { data: evidenceRows }] = await Promise.all([
      withSupabaseTimeout(
        supabase
          .from('case_events')
          .select(CASE_EVENT_COLUMNS)
          .in('case_id', caseIds)
          .eq('user_id', userId)
          .order('created_at', { ascending: true })
          .limit(200),
        8000,
        'fetchCaseEvents'
      ),
      withSupabaseTimeout(
        supabase
          .from('evidence')
          .select(EVIDENCE_COLUMNS)
          .in('case_id', caseIds)
          .eq('user_id', userId)
          .limit(100),
        8000,
        'fetchEvidence'
      ),
    ]);

    const cases: CyberCase[] = await Promise.all(
      (caseRows as any[]).map(async (row) => {
        const events = ((eventRows || []) as any[])
          .filter((e) => e.case_id === row.id)
          .map((e) => ({
            id: e.id,
            caseId: e.case_id,
            dayLabel: e.day_label || 'Today',
            title: e.title || 'Update recorded',
            detail: e.detail || '',
            timestamp: e.created_at || new Date().toISOString(),
            type: e.event_type || 'status',
          }));

        const evidence: EvidenceItem[] = await Promise.all(
          ((evidenceRows || []) as any[])
            .filter((ev) => ev.case_id === row.id)
            .slice(0, MAX_EVIDENCE_FILES_PER_CASE)
            .map(async (ev) => ({
              id: ev.id,
              caseId: ev.case_id,
              label: ev.label || 'Evidence',
              type: ev.type || 'screenshot',
              redactedPreview: Boolean(ev.redacted_preview),
              blurSensitive: Boolean(ev.redacted_preview),
              sizeBytes: ev.size_bytes ?? undefined,
              uploadedAt: ev.uploaded_at || new Date().toISOString(),
              dataUrl: ev.storage_path
                ? (await getEvidenceSignedUrl(ev.storage_path)) || undefined
                : undefined,
              note: ev.note || undefined,
            }))
        );

        return {
          id: row.id,
          title: row.title || `${row.category || 'Incident'} report`,
          category: (row.category as ScamCategory) || 'Other / Unsure',
          contactMethod: (row.contact_method as ContactMethod) || 'SMS',
          summary: row.description_en || row.summary || '',
          severity: (row.severity as SeverityLevel) || 'MEDIUM',
          severityReason: row.severity_reason || '',
          status: (row.status as CaseStatus) || 'Awaiting citizen action',
          moneyLost: Boolean(row.money_lost),
          lossRange: row.loss_range || 'No loss (prevented)',
          affectedBank: row.affected_bank || undefined,
          whenHappened: row.when_happened || 'Today',
          sharedCredentials: Boolean(row.shared_credentials),
          vulnerableAffected: Boolean(row.vulnerable_affected),
          recommendedRouteId: row.recommended_route_id || 'chakshu-dot',
          acknowledgementNumber: row.acknowledgement_number || undefined,
          filedAt: row.filed_at || new Date().toISOString(),
          shareToCommunity: Boolean(row.share_to_community),
          draftText: row.draft_text || row.description_en || '',
          originalDescription: row.original_description || undefined,
          originalLanguage: row.original_language || undefined,
          translationConfirmed: Boolean(row.translation_confirmed ?? true),
          coarseArea: row.coarse_area || undefined,
          city: row.city || undefined,
          pincode: row.pincode || undefined,
          lat: typeof row.lat === 'number' ? row.lat : undefined,
          lng: typeof row.lng === 'number' ? row.lng : undefined,
          events,
          evidence,
          stages: Array.isArray(row.stages)
            ? row.stages
            : [
                { stageNumber: 1, status: 'active' },
                { stageNumber: 2, status: 'upcoming' },
                { stageNumber: 3, status: 'upcoming' },
                { stageNumber: 4, status: 'upcoming' },
                { stageNumber: 5, status: 'upcoming' },
                { stageNumber: 6, status: 'upcoming' },
              ],
        };
      })
    );

    return cases;
  } catch (err) {
    console.warn('[dataAdapter] fetchUserCases exception:', err);
    return null;
  }
}

export async function submitReportRecord(params: {
  newCase: CyberCase;
  communityReport?: CommunityReport;
  userId?: string | null;
}): Promise<{ mode: 'supabase' | 'demo'; synced: boolean; bundleId?: string }> {
  if (!supabase || !params.userId || getEffectiveDataMode() === 'demo') {
    return { mode: DATA_MODE === 'supabase' ? getEffectiveDataMode() : 'demo', synced: false };
  }

  const { newCase, communityReport, userId } = params;
  const roundedLat = roundCoord3(newCase.lat ?? communityReport?.lat);
  const roundedLng = roundCoord3(newCase.lng ?? communityReport?.lng);

  try {
    // 1. Insert private case (strip any inline base64 strings defensively;
    //    affected_bank stays strictly private to `cases`).
    const baseCasePayload: Record<string, unknown> = {
      id: newCase.id,
      user_id: userId,
      title: stripInlineDataUrls(newCase.title),
      category: newCase.category,
      contact_method: newCase.contactMethod,
      original_description: stripInlineDataUrls(newCase.originalDescription || newCase.summary),
      original_language: newCase.originalLanguage || 'en',
      description_en: stripInlineDataUrls(newCase.summary),
      translation_confirmed: Boolean(newCase.translationConfirmed ?? true),
      summary: stripInlineDataUrls(newCase.summary),
      draft_text: stripInlineDataUrls(newCase.draftText),
      severity: newCase.severity,
      severity_reason: newCase.severityReason,
      status: newCase.status,
      money_lost: newCase.moneyLost,
      loss_range: newCase.lossRange,
      when_happened: newCase.whenHappened,
      shared_credentials: newCase.sharedCredentials,
      vulnerable_affected: newCase.vulnerableAffected,
      recommended_route_id: newCase.recommendedRouteId,
      acknowledgement_number: newCase.acknowledgementNumber || null,
      share_to_community: newCase.shareToCommunity,
      coarse_area: newCase.coarseArea || null,
      city: newCase.city || null,
      pincode: newCase.pincode || null,
      lat: roundedLat,
      lng: roundedLng,
      stages: newCase.stages,
      filed_at: newCase.filedAt,
    };

    const payloadWithBank = {
      ...baseCasePayload,
      affected_bank: newCase.affectedBank || null,
    };

    let { error: caseErr } = await withSupabaseTimeout(
      supabase.from('cases').insert(payloadWithBank),
      8000,
      'insert-case'
    );
    if (caseErr && /affected_bank/i.test(caseErr.message)) {
      console.warn(
        '[dataAdapter] affected_bank column missing on remote cases table; retrying without it.'
      );
      const retryRes = await withSupabaseTimeout(
        supabase.from('cases').insert(baseCasePayload),
        8000,
        'insert-case-retry'
      );
      caseErr = retryRes.error;
    }

    if (caseErr) {
      console.warn('[dataAdapter] cases insert error:', caseErr.message);
      return { mode: 'supabase', synced: false };
    }

    // 2. Insert initial case_events row
    const initialEvent = newCase.events[0];
    if (initialEvent) {
      const { error: evErr } = await withSupabaseTimeout(
        supabase.from('case_events').insert({
          id: initialEvent.id,
          case_id: newCase.id,
          user_id: userId,
          day_label: initialEvent.dayLabel,
          title: initialEvent.title,
          detail: stripInlineDataUrls(initialEvent.detail),
          event_type: initialEvent.type,
        }),
        8000,
        'insert-case-event'
      );
      if (evErr) console.warn('[dataAdapter] case_events insert error:', evErr.message);
    }

    // 3. Upload private evidence screenshots strictly to `evidence-private` bucket (max 5 files)
    if (newCase.evidence.length > 0) {
      await Promise.all(
        newCase.evidence
          .slice(0, MAX_EVIDENCE_FILES_PER_CASE)
          .map((item) => uploadEvidenceRecord({ userId, caseId: newCase.id, item }))
      );
    }

    // 4. Optional consented community report → round coords (3 dec), strip PII, merge into 24h bundle
    let bundleId: string | undefined;
    if (communityReport && newCase.shareToCommunity) {
      const nowIso = new Date().toISOString();
      const bundleKey = buildBundleKey({
        scamType: communityReport.scamType,
        coarseArea: communityReport.coarseArea,
        pincode: communityReport.pincode,
        identifier: communityReport.reportedIdentifier || communityReport.numberOrHandle,
      });

      const { data: existingBundle } = await withSupabaseTimeout(
        supabase
          .from('report_bundles')
          .select('id, report_count, evidence_count, window_started_at, dispatch_at')
          .eq('bundle_key', bundleKey)
          .eq('dispatch_status', 'accumulating')
          .gt('dispatch_at', nowIso)
          .order('window_started_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        8000,
        'lookup-bundle'
      );

      if (existingBundle?.id) {
        bundleId = existingBundle.id;
        const { error: bundleUpdateErr } = await withSupabaseTimeout(
          supabase
            .from('report_bundles')
            .update({
              report_count: Number(existingBundle.report_count ?? 1) + 1,
              evidence_count:
                Number(existingBundle.evidence_count ?? 0) + (communityReport.evidenceCount ?? 0),
            })
            .eq('id', existingBundle.id),
          8000,
          'update-bundle'
        );
        if (bundleUpdateErr) {
          console.warn('[dataAdapter] report_bundles merge error:', bundleUpdateErr.message);
        }
      } else {
        const dispatchIso = new Date(Date.now() + TWENTY_FOUR_HOURS_MS).toISOString();
        const { data: newBundle, error: bundleInsertErr } = await withSupabaseTimeout(
          supabase
            .from('report_bundles')
            .insert({
              bundle_key: bundleKey,
              scam_type: communityReport.scamType,
              coarse_area: communityReport.coarseArea,
              pincode: communityReport.pincode,
              lat: roundedLat,
              lng: roundedLng,
              target_authority: communityReport.targetAuthority,
              report_count: 1,
              evidence_count: communityReport.evidenceCount ?? 0,
              window_started_at: nowIso,
              dispatch_at: dispatchIso,
              dispatch_status: 'accumulating',
            })
            .select('id')
            .single(),
          8000,
          'insert-bundle'
        );

        if (bundleInsertErr) {
          console.warn('[dataAdapter] report_bundles insert error:', bundleInsertErr.message);
        } else if (newBundle?.id) {
          bundleId = newBundle.id;
        }
      }

      const redactedSummary = stripPiiForCommunity(
        communityReport.redactedSummary || communityReport.whatWasAsked
      );
      const { error: commErr } = await withSupabaseTimeout(
        supabase.from('community_reports').insert({
          id: communityReport.id,
          bundle_id: bundleId || null,
          bundle_key: bundleKey,
          scam_type: communityReport.scamType,
          contact_method: communityReport.contactMethod,
          what_was_asked: redactedSummary,
          redacted_summary: redactedSummary,
          loss_range: communityReport.lossRange,
          coarse_area: communityReport.coarseArea,
          city: communityReport.city || null,
          pincode: communityReport.pincode,
          lat: roundedLat,
          lng: roundedLng,
          target_authority: communityReport.targetAuthority,
          routed_authority: communityReport.routedAuthority || communityReport.targetAuthority,
          reported_identifier: communityReport.reportedIdentifier || null,
          severity: communityReport.severity || newCase.severity,
          severity_reason: communityReport.severityReason || newCase.severityReason,
          evidence_count: communityReport.evidenceCount ?? 0,
          window_started_at: communityReport.windowStartedAt,
          dispatch_at: communityReport.dispatchAt,
          dispatch_status: 'accumulating',
          verification: 'Accumulating 24h bundle',
          reporter_id: userId,
        }),
        8000,
        'insert-community-report'
      );

      if (commErr) {
        console.warn('[dataAdapter] community_reports insert error:', commErr.message);
      } else {
        // Invalidate 30s cache so post-mutation refreshes pick up the new report
        invalidateCommunityCache();
      }
    }

    return { mode: 'supabase', synced: true, bundleId };
  } catch (err) {
    console.warn('[dataAdapter] submitReportRecord exception:', err);
    return { mode: getEffectiveDataMode(), synced: false };
  }
}

// -----------------------------------------------------------------------------
// Corroborations & Disputes
// -----------------------------------------------------------------------------

export async function corroborateReportRecord(params: {
  reportId: string;
  userId?: string | null;
  nextCount: number;
}): Promise<boolean> {
  if (!supabase || getEffectiveDataMode() === 'demo') return false;
  try {
    const { error: corrErr } = await withSupabaseTimeout(
      supabase.from('report_corroborations').insert({
        report_id: params.reportId,
        user_id: params.userId || null,
        created_at: new Date().toISOString(),
      }),
      8000,
      'corroborate'
    );
    if (corrErr) {
      console.warn('[dataAdapter] report_corroborations insert error:', corrErr.message);
      return false;
    }

    // Attempt to update linked bundle count if visible
    const { data: pubRow } = await withSupabaseTimeout(
      supabase
        .from('public_community_reports')
        .select('bundle_id')
        .eq('id', params.reportId)
        .maybeSingle(),
      8000,
      'corroborate-bundle-lookup'
    );

    const bundleId = (pubRow as { bundle_id?: string | null } | null)?.bundle_id;
    if (bundleId) {
      await withSupabaseTimeout(
        supabase.from('report_bundles').update({ report_count: params.nextCount }).eq('id', bundleId),
        8000,
        'corroborate-bundle-update'
      );
    }

    invalidateCommunityCache();
    return true;
  } catch (err) {
    console.warn('[dataAdapter] corroborateReportRecord exception:', err);
    return false;
  }
}

export async function submitDisputeRecord(params: {
  dispute: Omit<DisputeRecord, 'id' | 'submittedAt'>;
  userId?: string | null;
}): Promise<boolean> {
  if (!supabase || getEffectiveDataMode() === 'demo') return false;
  try {
    const { error } = await withSupabaseTimeout(
      supabase.from('report_disputes').insert({
        report_id: params.dispute.reportId,
        identifier: params.dispute.identifier,
        reason: stripPiiForCommunity(params.dispute.reason),
        contact: params.dispute.contact,
        user_id: params.userId || null,
        submitted_at: new Date().toISOString(),
      }),
      8000,
      'submit-dispute'
    );
    if (error) {
      console.warn('[dataAdapter] report_disputes insert error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[dataAdapter] submitDisputeRecord exception:', err);
    return false;
  }
}
