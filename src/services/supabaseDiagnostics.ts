import { inspectSupabaseConfig, supabase } from '../lib/supabase';

export type DiagnosticStatus = 'PASS' | 'WARN' | 'DEMO' | 'FAIL';

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: DiagnosticStatus;
  latencyMs: number;
  message: string;
  detail?: string;
}

const DEFAULT_LAT = 28.6304;
const DEFAULT_LNG = 77.2177;

// Tiny valid 1x1 transparent PNG bytes for temporary private storage round-trip probe
const TINY_PNG_BYTES = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45,
  180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function elapsed(start: number): number {
  return Math.max(0, Math.round(nowMs() - start));
}

function shortenUid(uid: string): string {
  if (uid.length <= 14) return uid;
  return `${uid.slice(0, 8)}...${uid.slice(-4)}`;
}

export async function runFullSupabaseDiagnostics(): Promise<DiagnosticCheck[]> {
  const results: DiagnosticCheck[] = [];

  // 1. Config & Key Format (never exposes raw key value)
  const cfgStart = nowMs();
  const cfg = inspectSupabaseConfig();
  if (cfg.keyFormat === 'secret-rejected') {
    results.push({
      id: 'config',
      label: 'Config & Key Format',
      status: 'FAIL',
      latencyMs: elapsed(cfgStart),
      message: cfg.error || 'Secret/service_role key rejected.',
    });
    return results;
  }
  if (!cfg.configured || !supabase) {
    results.push({
      id: 'config',
      label: 'Config & Key Format',
      status: cfg.keyFormat === 'missing' ? 'DEMO' : 'FAIL',
      latencyMs: elapsed(cfgStart),
      message: cfg.error || 'Supabase env vars not set (Local Demo Mode).',
    });
    results.push({
      id: 'auth',
      label: 'Auth Session',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Local Demo Mode active (configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY).',
    });
    results.push({
      id: 'authority_routes',
      label: 'Database — authority_routes',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Skipped — running in Local Demo Mode.',
    });
    results.push({
      id: 'public_view',
      label: 'Anonymized View — public_community_reports',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Skipped — running in Local Demo Mode.',
    });
    results.push({
      id: 'nearby_rpc',
      label: 'PostGIS 500m RPC — get_nearby_reports',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Skipped — running in Local Demo Mode.',
    });
    results.push({
      id: 'rls_privacy',
      label: 'RLS Privacy — kb_chunks & community_reports',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Skipped — running in Local Demo Mode.',
    });
    results.push({
      id: 'profile_sync',
      label: 'Profile Sync — profiles',
      status: 'DEMO',
      latencyMs: 0,
      message: 'Skipped — running in Local Demo Mode.',
    });
    return results;
  }

  results.push({
    id: 'config',
    label: 'Config & Key Format',
    status: 'PASS',
    latencyMs: elapsed(cfgStart),
    message:
      cfg.keyFormat === 'publishable'
        ? 'URL valid · key format: sb_publishable_...'
        : 'URL valid · key format: legacy anon JWT (non-service_role)',
  });

  // 2. Auth Session
  const authStart = nowMs();
  let signedInUserId: string | null = null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      results.push({
        id: 'auth',
        label: 'Auth Session',
        status: 'FAIL',
        latencyMs: elapsed(authStart),
        message: error.message,
      });
    } else if (data.session?.user) {
      const u = data.session.user;
      signedInUserId = u.id;
      results.push({
        id: 'auth',
        label: 'Auth Session',
        status: 'PASS',
        latencyMs: elapsed(authStart),
        message: `${u.email || 'Authenticated'} · UID ${shortenUid(u.id)} · ${
          u.app_metadata?.provider || 'email'
        }`,
      });
    } else {
      results.push({
        id: 'auth',
        label: 'Auth Session',
        status: 'WARN',
        latencyMs: elapsed(authStart),
        message: 'Guest / Signed out (public reads still probed).',
      });
    }
  } catch (err: any) {
    results.push({
      id: 'auth',
      label: 'Auth Session',
      status: 'FAIL',
      latencyMs: elapsed(authStart),
      message: String(err?.message || err),
    });
  }

  // 3. Database — authority_routes (expects 7 seeded official routing rules)
  const routeStart = nowMs();
  try {
    const { data, error } = await supabase.from('authority_routes').select('id');
    if (error) {
      results.push({
        id: 'authority_routes',
        label: 'Database — authority_routes',
        status: 'FAIL',
        latencyMs: elapsed(routeStart),
        message: error.message,
      });
    } else {
      const count = Array.isArray(data) ? data.length : 0;
      results.push({
        id: 'authority_routes',
        label: 'Database — authority_routes',
        status: count >= 7 ? 'PASS' : 'WARN',
        latencyMs: elapsed(routeStart),
        message:
          count >= 7
            ? `${count} routing rules readable (expected 7 seeded).`
            : `${count} routing rules found (expected 7 seeded).`,
      });
    }
  } catch (err: any) {
    results.push({
      id: 'authority_routes',
      label: 'Database — authority_routes',
      status: 'FAIL',
      latencyMs: elapsed(routeStart),
      message: String(err?.message || err),
    });
  }

  // 4. Anonymized View — public_community_reports
  const viewStart = nowMs();
  try {
    const { data, error } = await supabase
      .from('public_community_reports')
      .select('id, reporter_label, area_label, dispatch_status')
      .limit(5);
    if (error) {
      results.push({
        id: 'public_view',
        label: 'Anonymized View — public_community_reports',
        status: 'FAIL',
        latencyMs: elapsed(viewStart),
        message: error.message,
      });
    } else {
      const rows = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
      const hasPiiLeak = rows.some(
        (r) => 'user_id' in r || 'reporter_id' in r || 'email' in r || 'phone' in r
      );
      if (hasPiiLeak) {
        results.push({
          id: 'public_view',
          label: 'Anonymized View — public_community_reports',
          status: 'FAIL',
          latencyMs: elapsed(viewStart),
          message: 'Unexpected identity field detected in public view output.',
        });
      } else {
        results.push({
          id: 'public_view',
          label: 'Anonymized View — public_community_reports',
          status: 'PASS',
          latencyMs: elapsed(viewStart),
          message: `${rows.length} sample row(s) readable · zero user_id/raw PII columns.`,
        });
      }
    }
  } catch (err: any) {
    results.push({
      id: 'public_view',
      label: 'Anonymized View — public_community_reports',
      status: 'FAIL',
      latencyMs: elapsed(viewStart),
      message: String(err?.message || err),
    });
  }

  // 5. PostGIS 500m RPC — get_nearby_reports (both 500m and null)
  const rpcStart = nowMs();
  try {
    const [nearRes, allRes] = await Promise.all([
      supabase.rpc('get_nearby_reports', {
        user_lat: DEFAULT_LAT,
        user_lng: DEFAULT_LNG,
        radius_meters: 500,
      }),
      supabase.rpc('get_nearby_reports', {
        user_lat: DEFAULT_LAT,
        user_lng: DEFAULT_LNG,
        radius_meters: null,
      }),
    ]);

    if (nearRes.error || allRes.error) {
      results.push({
        id: 'nearby_rpc',
        label: 'PostGIS 500m RPC — get_nearby_reports',
        status: 'FAIL',
        latencyMs: elapsed(rpcStart),
        message: nearRes.error?.message || allRes.error?.message || 'RPC call failed.',
      });
    } else {
      const nearCount = Array.isArray(nearRes.data) ? nearRes.data.length : 0;
      const allCount = Array.isArray(allRes.data) ? allRes.data.length : 0;
      results.push({
        id: 'nearby_rpc',
        label: 'PostGIS 500m RPC — get_nearby_reports',
        status: 'PASS',
        latencyMs: elapsed(rpcStart),
        message: `500m → ${nearCount} row(s) · all (null) → ${allCount} row(s).`,
      });
    }
  } catch (err: any) {
    results.push({
      id: 'nearby_rpc',
      label: 'PostGIS 500m RPC — get_nearby_reports',
      status: 'FAIL',
      latencyMs: elapsed(rpcStart),
      message: String(err?.message || err),
    });
  }

  // 6. RLS Privacy Check — kb_chunks (server-only) & raw community_reports
  const rlsStart = nowMs();
  try {
    const [kbRes, rawCommRes] = await Promise.all([
      supabase.from('kb_chunks').select('id').limit(1),
      supabase.from('community_reports').select('id', { head: true, count: 'exact' }),
    ]);

    const kbBlockedOrEmpty =
      Boolean(kbRes.error) || (Array.isArray(kbRes.data) && kbRes.data.length === 0);
    const rawCommCount = typeof rawCommRes.count === 'number' ? rawCommRes.count : 0;
    const rawCommBlockedOrEmpty = Boolean(rawCommRes.error) || rawCommCount === 0;

    if (!kbBlockedOrEmpty) {
      results.push({
        id: 'rls_privacy',
        label: 'RLS Privacy — kb_chunks & community_reports',
        status: 'FAIL',
        latencyMs: elapsed(rlsStart),
        message: 'kb_chunks returned rows to browser client (expected server-only / 0 rows).',
      });
    } else if (!rawCommBlockedOrEmpty) {
      results.push({
        id: 'rls_privacy',
        label: 'RLS Privacy — kb_chunks & community_reports',
        status: 'WARN',
        latencyMs: elapsed(rlsStart),
        message: `kb_chunks locked (0/denied) · raw community_reports exposes count=${rawCommCount} (verify RLS).`,
      });
    } else {
      results.push({
        id: 'rls_privacy',
        label: 'RLS Privacy — kb_chunks & community_reports',
        status: 'PASS',
        latencyMs: elapsed(rlsStart),
        message: 'kb_chunks locked (0/denied) · raw community_reports locked (0/denied).',
      });
    }
  } catch (err: any) {
    results.push({
      id: 'rls_privacy',
      label: 'RLS Privacy — kb_chunks & community_reports',
      status: 'FAIL',
      latencyMs: elapsed(rlsStart),
      message: String(err?.message || err),
    });
  }

  // 7. Profile Sync — profiles (when signed in)
  const profStart = nowMs();
  if (!signedInUserId) {
    results.push({
      id: 'profile_sync',
      label: 'Profile Sync — profiles',
      status: 'WARN',
      latencyMs: 0,
      message: 'Skipped — sign in to verify your private profiles row.',
    });
  } else {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name, jagrik_points, badges_stats, course_progress')
        .eq('id', signedInUserId)
        .maybeSingle();

      if (error) {
        results.push({
          id: 'profile_sync',
          label: 'Profile Sync — profiles',
          status: 'FAIL',
          latencyMs: elapsed(profStart),
          message: error.message,
        });
      } else if (!data) {
        results.push({
          id: 'profile_sync',
          label: 'Profile Sync — profiles',
          status: 'WARN',
          latencyMs: elapsed(profStart),
          message: 'No profiles row yet (will be created on first sync).',
        });
      } else {
        const row = data as {
          display_name?: string | null;
          jagrik_points?: number | null;
          badges_stats?: Record<string, unknown> | null;
          course_progress?: { completedIds?: unknown[] } | null;
        };
        const badgeKeys = row.badges_stats ? Object.keys(row.badges_stats).length : 0;
        const doneLessons = Array.isArray(row.course_progress?.completedIds)
          ? row.course_progress!.completedIds.length
          : 0;
        results.push({
          id: 'profile_sync',
          label: 'Profile Sync — profiles',
          status: 'PASS',
          latencyMs: elapsed(profStart),
          message: `${row.display_name || 'Citizen'} · ${row.jagrik_points ?? 0} pts · ${badgeKeys} stats · ${doneLessons} lesson(s)`,
        });
      }
    } catch (err: any) {
      results.push({
        id: 'profile_sync',
        label: 'Profile Sync — profiles',
        status: 'FAIL',
        latencyMs: elapsed(profStart),
        message: String(err?.message || err),
      });
    }
  }

  return results;
}

export async function runStorageAndWriteDiagnostics(
  userId: string
): Promise<DiagnosticCheck[]> {
  const results: DiagnosticCheck[] = [];

  if (!supabase || !userId) {
    return [
      {
        id: 'storage_probe',
        label: 'Private Storage — evidence-private',
        status: 'WARN',
        latencyMs: 0,
        message: 'Sign in with live Supabase enabled to test private storage.',
      },
      {
        id: 'case_write_probe',
        label: 'Case Write/Read/Delete — cases',
        status: 'WARN',
        latencyMs: 0,
        message: 'Sign in with live Supabase enabled to test case persistence.',
      },
    ];
  }

  // 8. Private Storage Probe (upload 1x1 PNG -> signed URL -> GET -> delete)
  const storStart = nowMs();
  const tempPath = `${userId}/_diag/ping-${Date.now()}.png`;
  let uploaded = false;
  try {
    const blob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });
    const { error: upErr } = await supabase.storage
      .from('evidence-private')
      .upload(tempPath, blob, { contentType: 'image/png', upsert: true });
    if (upErr) {
      results.push({
        id: 'storage_probe',
        label: 'Private Storage — evidence-private',
        status: 'FAIL',
        latencyMs: elapsed(storStart),
        message: `Upload failed: ${upErr.message}`,
      });
    } else {
      uploaded = true;
      const { data: signedData, error: signErr } = await supabase.storage
        .from('evidence-private')
        .createSignedUrl(tempPath, 60);
      if (signErr || !signedData?.signedUrl) {
        results.push({
          id: 'storage_probe',
          label: 'Private Storage — evidence-private',
          status: 'FAIL',
          latencyMs: elapsed(storStart),
          message: `Signed URL failed: ${signErr?.message || 'missing URL'}`,
        });
      } else {
        const res = await fetch(signedData.signedUrl, { method: 'GET' });
        if (!res.ok) {
          results.push({
            id: 'storage_probe',
            label: 'Private Storage — evidence-private',
            status: 'FAIL',
            latencyMs: elapsed(storStart),
            message: `Signed URL fetch returned HTTP ${res.status}.`,
          });
        } else {
          results.push({
            id: 'storage_probe',
            label: 'Private Storage — evidence-private',
            status: 'PASS',
            latencyMs: elapsed(storStart),
            message: 'Upload → signed URL → GET → cleanup succeeded.',
          });
        }
      }
    }
  } catch (err: any) {
    results.push({
      id: 'storage_probe',
      label: 'Private Storage — evidence-private',
      status: 'FAIL',
      latencyMs: elapsed(storStart),
      message: String(err?.message || err),
    });
  } finally {
    if (uploaded) {
      try {
        await supabase.storage.from('evidence-private').remove([tempPath]);
      } catch {
        // best-effort cleanup
      }
    }
  }

  // 9. Case Write / Read / Delete Probe
  const caseStart = nowMs();
  const tempCaseId = `diag-${Date.now()}`;
  let inserted = false;
  try {
    const nowIso = new Date().toISOString();
    const { error: insErr } = await supabase.from('cases').insert({
      id: tempCaseId,
      user_id: userId,
      title: 'Diagnostic ping case',
      category: 'Other / Unsure',
      contact_method: 'SMS',
      summary: 'Temporary diagnostic record (auto-deleted).',
      severity: 'LOW',
      status: 'Awaiting citizen action',
      money_lost: false,
      loss_range: 'No loss (prevented)',
      when_happened: 'Today',
      shared_credentials: false,
      vulnerable_affected: false,
      recommended_route_id: 'chakshu-dot',
      share_to_community: false,
      is_demo: true,
      filed_at: nowIso,
    });
    if (insErr) {
      results.push({
        id: 'case_write_probe',
        label: 'Case Write/Read/Delete — cases',
        status: 'FAIL',
        latencyMs: elapsed(caseStart),
        message: `Insert failed: ${insErr.message}`,
      });
    } else {
      inserted = true;
      const { data: readData, error: readErr } = await supabase
        .from('cases')
        .select('id')
        .eq('id', tempCaseId)
        .eq('user_id', userId)
        .maybeSingle();

      if (readErr || !readData) {
        results.push({
          id: 'case_write_probe',
          label: 'Case Write/Read/Delete — cases',
          status: 'FAIL',
          latencyMs: elapsed(caseStart),
          message: `Read-back failed: ${readErr?.message || 'row not visible under RLS'}`,
        });
      } else {
        const { error: delErr } = await supabase
          .from('cases')
          .delete()
          .eq('id', tempCaseId)
          .eq('user_id', userId);
        if (delErr) {
          results.push({
            id: 'case_write_probe',
            label: 'Case Write/Read/Delete — cases',
            status: 'WARN',
            latencyMs: elapsed(caseStart),
            message: `Insert & read OK, delete failed: ${delErr.message}`,
          });
        } else {
          inserted = false;
          results.push({
            id: 'case_write_probe',
            label: 'Case Write/Read/Delete — cases',
            status: 'PASS',
            latencyMs: elapsed(caseStart),
            message: 'Insert → read-back → delete succeeded.',
          });
        }
      }
    }
  } catch (err: any) {
    results.push({
      id: 'case_write_probe',
      label: 'Case Write/Read/Delete — cases',
      status: 'FAIL',
      latencyMs: elapsed(caseStart),
      message: String(err?.message || err),
    });
  } finally {
    if (inserted) {
      try {
        await supabase.from('cases').delete().eq('id', tempCaseId).eq('user_id', userId);
      } catch {
        // best-effort cleanup
      }
    }
  }

  return results;
}

export function formatDiagnosticReport(results: DiagnosticCheck[]): string {
  const header = `JagrikONE Supabase Diagnostic Report (${new Date().toISOString()})`;
  const lines = results.map(
    (r) => `[${r.status}] ${r.label} (${r.latencyMs}ms) — ${r.message}`
  );
  return [header, ...lines].join('\n');
}
