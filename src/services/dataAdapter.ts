import type { Session, User } from '@supabase/supabase-js';
import {
  DATA_MODE,
  isSupabaseConfigured,
  supabase,
  type DbProfileRow,
  type DbPublicCommunityReportRow,
} from '../lib/supabase';
import type {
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
import { normalizeIdentifier, TWENTY_FOUR_HOURS_MS } from '../lib/dispatch';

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
 * Rounds coordinates to 3 decimal places (~111m coarse precision) before any
 * public community write or bundle aggregation.
 */
export function roundCoord3(value?: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

/**
 * Strips secrets (OTP/PIN/card numbers), emails, Aadhaar/PAN-like tokens, and
 * raw phone numbers before inserting text into public community tables.
 */
export function stripPiiForCommunity(input: string): string {
  if (!input) return '';
  return input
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
  return cleaned || `evidence-${Date.now()}.jpg`;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; ext: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = match[1] || 'image/jpeg';
  const base64 = match[2];
  try {
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    return { blob: new Blob([bytes], { type: mimeType }), mimeType, ext };
  } catch {
    return null;
  }
}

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

  return {
    id: row.id,
    scamType: (row.scam_type as ScamCategory) || 'Other / Unsure',
    contactMethod: (row.contact_method as ContactMethod) || 'SMS',
    whatWasAsked: row.what_was_asked || row.redacted_summary || 'Reported suspicious pattern.',
    redactedSummary: row.redacted_summary || row.what_was_asked || undefined,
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
    verification:
      (row.verification as VerificationLevel) ||
      (isDispatched ? 'Dispatched to authority' : 'Accumulating 24h bundle'),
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
    const { error } = await supabase
      .from('public_community_reports')
      .select('id', { head: true, count: 'exact' });
    if (error) {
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
  return DATA_MODE;
}

// -----------------------------------------------------------------------------
// Auth & Profile Helpers (Optional Supabase Auth)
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
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('[dataAdapter] getSession error:', error.message);
      return { session: null, user: null };
    }
    return { session: data.session, user: mapAuthUser(data.session?.user) };
  } catch {
    return { session: null, user: null };
  }
}

export function onAuthChange(
  callback: (user: AdapterAuthUser | null) => void
): () => void {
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
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export async function signInWithGoogle(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || err) };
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
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) return { ok: false, error: error.message };
    const mapped = mapAuthUser(data.user);
    if (mapped?.id && mapped.displayName) {
      await supabase
        .from('profiles')
        .upsert(
          {
            id: mapped.id,
            display_name: mapped.displayName,
            ...(mapped.coarseArea ? { coarse_area: mapped.coarseArea } : {}),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
    }
    return { ok: true, user: mapped };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || err) };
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
    const { data, error } = await supabase.auth.signUp({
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
    });
    if (error) return { ok: false, error: error.message };
    const mapped = mapAuthUser(data.user);
    const needsEmailConfirm = !data.session;
    if (data.session && mapped?.id) {
      await supabase
        .from('profiles')
        .upsert(
          {
            id: mapped.id,
            display_name: cleanName,
            ...(cleanArea ? { coarse_area: cleanArea } : {}),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
    }
    return { ok: true, needsEmailConfirm, user: mapped };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || err) };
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
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn('[dataAdapter] signOut error:', err);
  }
}

export async function fetchProfileFromSupabase(
  userId: string
): Promise<{ profilePatch: Partial<Profile>; courseProgress?: AdapterCourseProgress } | null> {
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) {
      if (error) console.warn('[dataAdapter] fetchProfile error:', error.message);
      return null;
    }

    const row = data as DbProfileRow;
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

export async function syncProfileToSupabase(params: {
  userId: string;
  profile: Profile;
  courseProgress: AdapterCourseProgress;
}): Promise<boolean> {
  if (!supabase || !params.userId) return false;
  try {
    const { profile, courseProgress, userId } = params;
    const { error } = await supabase.from('profiles').upsert(
      {
        id: userId,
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
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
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
// Public Community Reads (STRICTLY view `public_community_reports` or RPC `get_nearby_reports`)
// -----------------------------------------------------------------------------

export async function fetchCommunityReports(params: {
  userLat?: number | null;
  userLng?: number | null;
  radiusMeters?: number | null;
  fallbackReports: CommunityReport[];
}): Promise<{ reports: CommunityReport[]; source: 'supabase' | 'demo' }> {
  if (!supabase) {
    return { reports: params.fallbackReports, source: 'demo' };
  }

  const hasCoords =
    typeof params.userLat === 'number' &&
    Number.isFinite(params.userLat) &&
    typeof params.userLng === 'number' &&
    Number.isFinite(params.userLng);

  const radius =
    params.radiusMeters === 500 && hasCoords ? 500 : null;

  try {
    // 1) Try RPC get_nearby_reports(user_lat, user_lng, radius_meters)
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_nearby_reports', {
      user_lat: hasCoords ? params.userLat : null,
      user_lng: hasCoords ? params.userLng : null,
      radius_meters: radius,
    });

    if (!rpcErr && Array.isArray(rpcData)) {
      return {
        reports: (rpcData as DbPublicCommunityReportRow[]).map(mapPublicRowToReport),
        source: 'supabase',
      };
    }

    if (rpcErr) {
      console.warn('[dataAdapter] get_nearby_reports RPC fallback to view:', rpcErr.message);
    }

    // 2) Safe fallback: public sanitized view ONLY (never raw community_reports)
    const { data: viewData, error: viewErr } = await supabase
      .from('public_community_reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (viewErr || !Array.isArray(viewData)) {
      if (viewErr) console.warn('[dataAdapter] public_community_reports read error:', viewErr.message);
      return { reports: params.fallbackReports, source: 'demo' };
    }

    return {
      reports: (viewData as DbPublicCommunityReportRow[]).map(mapPublicRowToReport),
      source: 'supabase',
    };
  } catch (err) {
    console.warn('[dataAdapter] fetchCommunityReports exception:', err);
    return { reports: params.fallbackReports, source: 'demo' };
  }
}

// -----------------------------------------------------------------------------
// Private Evidence Storage (`evidence-private` bucket, owner signed URLs only)
// -----------------------------------------------------------------------------

export async function getEvidenceSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!supabase || !storagePath) return null;
  try {
    const { data, error } = await supabase.storage
      .from('evidence-private')
      .createSignedUrl(storagePath, expiresInSeconds);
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
}): Promise<{ synced: boolean; storagePath?: string }> {
  if (!supabase || !params.userId) return { synced: false };

  const { userId, caseId, item } = params;
  let storagePath: string | undefined;
  let mimeType = 'image/jpeg';
  let sizeBytes = item.sizeBytes ?? 0;

  try {
    if (item.dataUrl && item.dataUrl.startsWith('data:')) {
      const converted = dataUrlToBlob(item.dataUrl);
      if (converted) {
        mimeType = converted.mimeType;
        sizeBytes = converted.blob.size;
        const safeName = sanitizeFileName(`${item.id}-${item.label}.${converted.ext}`);
        storagePath = `${userId}/${caseId}/${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('evidence-private')
          .upload(storagePath, converted.blob, {
            contentType: mimeType,
            upsert: true,
          });
        if (uploadErr) {
          console.warn('[dataAdapter] evidence-private upload error:', uploadErr.message);
          storagePath = undefined;
        }
      }
    }

    const { error: rowErr } = await supabase.from('evidence').insert({
      id: item.id,
      user_id: userId,
      case_id: caseId,
      label: item.label,
      type: item.type,
      storage_path: storagePath || null,
      mime_type: mimeType,
      size_bytes: sizeBytes || null,
      redacted_preview: Boolean(item.redactedPreview),
      note: item.note || null,
      uploaded_at: item.uploadedAt,
    });

    if (rowErr) {
      console.warn('[dataAdapter] evidence metadata insert error:', rowErr.message);
      return { synced: false, storagePath };
    }

    await supabase.from('case_events').insert({
      case_id: caseId,
      user_id: userId,
      day_label: 'Today',
      title: 'Evidence added to vault',
      detail: `${item.label} (${item.redactedPreview ? 'redacted preview' : 'original'}).`,
      event_type: 'evidence',
    });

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
  if (!supabase || !params.userId) return false;
  try {
    if (params.storagePath) {
      await supabase.storage.from('evidence-private').remove([params.storagePath]);
    }
    const { error } = await supabase
      .from('evidence')
      .delete()
      .eq('id', params.evidenceId)
      .eq('user_id', params.userId);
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
// Private Case Read & New Report Submission (cases + case_events + evidence + bundles)
// -----------------------------------------------------------------------------

export async function fetchUserCasesFromSupabase(userId: string): Promise<CyberCase[] | null> {
  if (!supabase || !userId) return null;
  try {
    const { data: caseRows, error } = await supabase
      .from('cases')
      .select('*')
      .eq('user_id', userId)
      .order('filed_at', { ascending: false });

    if (error || !Array.isArray(caseRows) || caseRows.length === 0) {
      if (error) console.warn('[dataAdapter] fetchUserCases error:', error.message);
      return null;
    }

    const caseIds = caseRows.map((c: any) => c.id);
    const [{ data: eventRows }, { data: evidenceRows }] = await Promise.all([
      supabase.from('case_events').select('*').in('case_id', caseIds).eq('user_id', userId),
      supabase.from('evidence').select('*').in('case_id', caseIds).eq('user_id', userId),
    ]);

    const cases: CyberCase[] = await Promise.all(
      caseRows.map(async (row: any) => {
        const events = (eventRows || [])
          .filter((e: any) => e.case_id === row.id)
          .map((e: any) => ({
            id: e.id,
            caseId: e.case_id,
            dayLabel: e.day_label || 'Today',
            title: e.title || 'Update recorded',
            detail: e.detail || '',
            timestamp: e.created_at || new Date().toISOString(),
            type: e.event_type || 'status',
          }));

        const evidence: EvidenceItem[] = await Promise.all(
          (evidenceRows || [])
            .filter((ev: any) => ev.case_id === row.id)
            .map(async (ev: any) => ({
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
  if (!supabase || !params.userId) {
    return { mode: DATA_MODE, synced: false };
  }

  const { newCase, communityReport, userId } = params;
  const roundedLat = roundCoord3(newCase.lat ?? communityReport?.lat);
  const roundedLng = roundCoord3(newCase.lng ?? communityReport?.lng);

  try {
    // 1. Insert private case (preserving BOTH original language text AND confirmed English)
    const { error: caseErr } = await supabase.from('cases').insert({
      id: newCase.id,
      user_id: userId,
      title: newCase.title,
      category: newCase.category,
      contact_method: newCase.contactMethod,
      original_description: newCase.originalDescription || newCase.summary,
      original_language: newCase.originalLanguage || 'en',
      description_en: newCase.summary,
      translation_confirmed: Boolean(newCase.translationConfirmed ?? true),
      summary: newCase.summary,
      draft_text: newCase.draftText,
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
    });

    if (caseErr) {
      console.warn('[dataAdapter] cases insert error:', caseErr.message);
      return { mode: 'supabase', synced: false };
    }

    // 2. Insert initial case_events row
    const initialEvent = newCase.events[0];
    if (initialEvent) {
      const { error: evErr } = await supabase.from('case_events').insert({
        id: initialEvent.id,
        case_id: newCase.id,
        user_id: userId,
        day_label: initialEvent.dayLabel,
        title: initialEvent.title,
        detail: initialEvent.detail,
        event_type: initialEvent.type,
      });
      if (evErr) console.warn('[dataAdapter] case_events insert error:', evErr.message);
    }

    // 3. Upload private evidence screenshots to evidence-private bucket
    if (newCase.evidence.length > 0) {
      await Promise.all(
        newCase.evidence.map((item) =>
          uploadEvidenceRecord({ userId, caseId: newCase.id, item })
        )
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

      const { data: existingBundle } = await supabase
        .from('report_bundles')
        .select('id, report_count, evidence_count, window_started_at, dispatch_at')
        .eq('bundle_key', bundleKey)
        .eq('dispatch_status', 'accumulating')
        .gt('dispatch_at', nowIso)
        .order('window_started_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingBundle?.id) {
        bundleId = existingBundle.id;
        const { error: bundleUpdateErr } = await supabase
          .from('report_bundles')
          .update({
            report_count: Number(existingBundle.report_count ?? 1) + 1,
            evidence_count:
              Number(existingBundle.evidence_count ?? 0) + (communityReport.evidenceCount ?? 0),
          })
          .eq('id', existingBundle.id);
        if (bundleUpdateErr) {
          console.warn('[dataAdapter] report_bundles merge error:', bundleUpdateErr.message);
        }
      } else {
        const dispatchIso = new Date(Date.now() + TWENTY_FOUR_HOURS_MS).toISOString();
        const { data: newBundle, error: bundleInsertErr } = await supabase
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
          .single();

        if (bundleInsertErr) {
          console.warn('[dataAdapter] report_bundles insert error:', bundleInsertErr.message);
        } else if (newBundle?.id) {
          bundleId = newBundle.id;
        }
      }

      const redactedSummary = stripPiiForCommunity(
        communityReport.redactedSummary || communityReport.whatWasAsked
      );
      const { error: commErr } = await supabase.from('community_reports').insert({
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
      });

      if (commErr) {
        console.warn('[dataAdapter] community_reports insert error:', commErr.message);
      }
    }

    return { mode: 'supabase', synced: true, bundleId };
  } catch (err) {
    console.warn('[dataAdapter] submitReportRecord exception:', err);
    return { mode: 'supabase', synced: false };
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
  if (!supabase) return false;
  try {
    const { error: corrErr } = await supabase.from('report_corroborations').insert({
      report_id: params.reportId,
      user_id: params.userId || null,
      created_at: new Date().toISOString(),
    });
    if (corrErr) {
      console.warn('[dataAdapter] report_corroborations insert error:', corrErr.message);
      return false;
    }

    // Attempt to update linked bundle count if visible
    const { data: pubRow } = await supabase
      .from('public_community_reports')
      .select('bundle_id')
      .eq('id', params.reportId)
      .maybeSingle();

    const bundleId = (pubRow as { bundle_id?: string | null } | null)?.bundle_id;
    if (bundleId) {
      await supabase
        .from('report_bundles')
        .update({ report_count: params.nextCount })
        .eq('id', bundleId);
    }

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
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('report_disputes').insert({
      report_id: params.dispute.reportId,
      identifier: params.dispute.identifier,
      reason: stripPiiForCommunity(params.dispute.reason),
      contact: params.dispute.contact,
      user_id: params.userId || null,
      submitted_at: new Date().toISOString(),
    });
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
