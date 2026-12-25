import { useEffect, useRef, useState, useCallback } from 'react';
import type {
  ChatMessage,
  CommunityReport,
  CyberCase,
  DisputeRecord,
  FamilyLink,
  Profile,
  UnansweredLog,
} from '../lib/supabaseSchema';
import {
  INITIAL_CASES,
  INITIAL_COMMUNITY_REPORTS,
  INITIAL_FAMILY,
  INITIAL_PROFILE,
} from '../data/seedData';
import { findMatchingActiveBundle } from '../lib/dispatch';
import {
  getEffectiveDataMode,
  isSupabaseConfigured,
  subscribeDataModeChange,
  type DbProfileRow,
} from '../lib/supabase';
import { MAX_EVIDENCE_FILES_PER_CASE } from '../lib/imageUtils';
import {
  corroborateReportRecord,
  fetchAuthorityRoutes,
  fetchCommunityReports,
  fetchProfileFromSupabase,
  fetchUserCasesFromSupabase,
  getCurrentAuthSession,
  onAuthChange,
  resetPasswordForEmail,
  serializeProfileRow,
  signInWithEmailOtp,
  signInWithGoogle,
  signInWithPassword,
  signOutSupabase,
  signUpWithPassword,
  submitDisputeRecord,
  submitReportRecord,
  syncProfileToSupabase,
  uploadEvidenceRecord,
  type AdapterAuthUser,
} from '../services/dataAdapter';

const STORAGE_KEY = 'jagrikone_demo_store_v2';
const THEME_KEY = 'jagrikone_theme';
const DEMO_ONBOARDED_KEY = 'jagrikone_demo_onboarded_v1';
const PROFILE_SYNC_DEBOUNCE_MS = 2500; // >= 2s debounce for Free-Tier DB write hygiene

function readSavedTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function readDemoOnboardedMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(DEMO_ONBOARDED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function markDemoOnboarded(alias: string): void {
  try {
    const key = alias.trim().toLowerCase() || 'citizen';
    const map = readDemoOnboardedMap();
    map[key] = true;
    localStorage.setItem(DEMO_ONBOARDED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export interface CourseProgress {
  watchedIds: string[];
  completedIds: string[];
  rewardedIds: string[];
  graduateBonusAwarded: boolean;
}

export interface JagrikStoreState {
  profile: Profile;
  cases: CyberCase[];
  communityReports: CommunityReport[];
  familyLinks: FamilyLink[];
  chatHistory: ChatMessage[];
  disputes: DisputeRecord[];
  unansweredLogs: UnansweredLog[];
  courseProgress: CourseProgress;
  toast: string | null;
}

const INITIAL_COURSE_PROGRESS: CourseProgress = {
  watchedIds: [],
  completedIds: [],
  rewardedIds: [],
  graduateBonusAwarded: false,
};

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

const DEFAULT_CHAT: ChatMessage[] = [
  {
    id: 'msg-welcome',
    role: 'assistant',
    text: 'Hello. I am the JagrikONE Help Assistant. I answer questions using our vetted Awareness Library, 7 Golden Rules, and official authority routing guide. I never ask for OTPs, PINs, or passwords. If you already lost money, use the red 1930 Emergency panel immediately.',
    timestamp: 'Now',
    sourceLabel: 'Grounded local knowledge base',
    actions: [
      { label: 'Where do I report a fake SMS?', tab: 'help' },
      { label: 'Open Checker', tab: 'check' },
    ],
  },
];

function hydrateCommunityReport(r: CommunityReport): CommunityReport {
  const now = Date.now();
  const count = Math.max(1, r.accumulatedReports ?? r.independentReports ?? 1);
  const startMs =
    r.windowStartedAt && Number.isFinite(Date.parse(r.windowStartedAt))
      ? Date.parse(r.windowStartedAt)
      : Number.isFinite(Date.parse(r.createdAt))
      ? Date.parse(r.createdAt)
      : now;
  const dispatchMs =
    r.dispatchAt && Number.isFinite(Date.parse(r.dispatchAt))
      ? Date.parse(r.dispatchAt)
      : startMs + 24 * 60 * 60 * 1000;
  const isDispatched = r.dispatchStatus === 'dispatched' || now >= dispatchMs;
  return {
    ...r,
    accumulatedReports: count,
    independentReports: count,
    windowStartedAt: new Date(startMs).toISOString(),
    dispatchAt: new Date(dispatchMs).toISOString(),
    dispatchStatus: isDispatched ? 'dispatched' : 'accumulating',
    dispatchedAt: isDispatched
      ? r.dispatchedAt || new Date(dispatchMs).toISOString()
      : undefined,
    targetAuthority: r.targetAuthority || r.routedAuthority?.split('(')[0].trim() || 'Chakshu',
  };
}

function loadInitialState(): Omit<JagrikStoreState, 'toast'> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const savedCourse: Partial<CourseProgress> = parsed.courseProgress ?? {};
      const hydratedCourse: CourseProgress = {
        watchedIds: Array.isArray(savedCourse.watchedIds) ? savedCourse.watchedIds : [],
        completedIds: Array.isArray(savedCourse.completedIds) ? savedCourse.completedIds : [],
        rewardedIds: Array.isArray(savedCourse.rewardedIds) ? savedCourse.rewardedIds : [],
        graduateBonusAwarded: Boolean(savedCourse.graduateBonusAwarded),
      };
      return {
        profile: {
          ...INITIAL_PROFILE,
          ...(parsed.profile ?? {}),
          stats: {
            ...INITIAL_PROFILE.stats,
            ...(parsed.profile?.stats ?? {}),
            courseLessonsCompleted: hydratedCourse.completedIds.length,
          },
        },
        courseProgress: hydratedCourse,
        cases: Array.isArray(parsed.cases) ? parsed.cases : INITIAL_CASES,
        communityReports: Array.isArray(parsed.communityReports)
          ? (() => {
              const savedById = new Map<string, CommunityReport>(
                parsed.communityReports.map((r: CommunityReport) => [r.id, r])
              );
              const mergedSeed = INITIAL_COMMUNITY_REPORTS.map((seed) => {
                const prev = savedById.get(seed.id);
                if (!prev) return hydrateCommunityReport(seed);
                const nextCount = Math.max(
                  seed.accumulatedReports,
                  prev.accumulatedReports ?? prev.independentReports ?? 1
                );
                return hydrateCommunityReport({
                  ...seed,
                  accumulatedReports: nextCount,
                  independentReports: nextCount,
                  userSupported: prev.userSupported,
                  dispatchStatus: prev.dispatchStatus ?? seed.dispatchStatus,
                  dispatchedAt: prev.dispatchedAt ?? seed.dispatchedAt,
                  windowStartedAt: prev.windowStartedAt ?? seed.windowStartedAt,
                  dispatchAt: prev.dispatchAt ?? seed.dispatchAt,
                  evidenceCount: prev.evidenceCount ?? seed.evidenceCount,
                });
              });
              const seedIds = new Set(INITIAL_COMMUNITY_REPORTS.map((s) => s.id));
              const customReports = parsed.communityReports
                .filter((r: CommunityReport) => !seedIds.has(r.id) && !r.isIllustrative)
                .map(hydrateCommunityReport);
              return [...customReports, ...mergedSeed];
            })()
          : INITIAL_COMMUNITY_REPORTS.map(hydrateCommunityReport),
        familyLinks: Array.isArray(parsed.familyLinks) ? parsed.familyLinks : INITIAL_FAMILY,
        chatHistory: Array.isArray(parsed.chatHistory) && parsed.chatHistory.length > 0
          ? parsed.chatHistory
          : DEFAULT_CHAT,
        disputes: Array.isArray(parsed.disputes) ? parsed.disputes : [],
        unansweredLogs: Array.isArray(parsed.unansweredLogs) ? parsed.unansweredLogs : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    profile: INITIAL_PROFILE,
    cases: INITIAL_CASES,
    communityReports: INITIAL_COMMUNITY_REPORTS,
    familyLinks: INITIAL_FAMILY,
    chatHistory: DEFAULT_CHAT,
    disputes: [],
    unansweredLogs: [],
    courseProgress: INITIAL_COURSE_PROGRESS,
  };
}

export function useJagrikStore() {
  const [state, setState] = useState<Omit<JagrikStoreState, 'toast'>>(loadInitialState);
  const [toast, setToast] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AdapterAuthUser | null>(null);
  const [dataMode, setDataMode] = useState<'supabase' | 'demo'>(getEffectiveDataMode);
  const [theme, setThemeState] = useState<'dark' | 'light'>(readSavedTheme);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean>(false);
  const lastSyncedProfileJsonRef = useRef<Record<string, string> | null>(null);

  useEffect(() => {
    return subscribeDataModeChange((nextMode) => {
      setDataMode(nextMode);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Dual-mode Supabase hydration: public view + optional Auth/profile/cases sync
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    const hydrateAuthAndPrivateData = async (user: AdapterAuthUser | null) => {
      if (!active) return;
      setAuthUser(user);
      if (!user) return;

      const remoteProfile = await fetchProfileFromSupabase(user.id);
      if (active) {
        const remoteTheme = remoteProfile?.profilePatch?.theme;
        if (remoteTheme === 'light' || remoteTheme === 'dark') {
          setThemeState(remoteTheme);
        }
        if (remoteProfile?.profilePatch?.onboardingCompleted === false) {
          setNeedsOnboarding(true);
        }
        setState((prev) => {
          const nextProfile = {
            ...prev.profile,
            ...(remoteProfile?.profilePatch || {}),
            ...(user.displayName && !remoteProfile?.profilePatch?.alias
              ? { alias: user.displayName }
              : {}),
            ...(user.coarseArea && !remoteProfile?.profilePatch?.coarseArea
              ? { coarseArea: user.coarseArea }
              : {}),
            authMethod: (user.provider === 'google' ? 'google' : 'email') as Profile['authMethod'],
          };
          const nextCourse = remoteProfile?.courseProgress ?? prev.courseProgress;
          if (remoteProfile) {
            const fullRow = serializeProfileRow(nextProfile, nextCourse);
            const snapshot: Record<string, string> = {};
            for (const [k, v] of Object.entries(fullRow)) {
              snapshot[k] = JSON.stringify(v ?? null);
            }
            lastSyncedProfileJsonRef.current = snapshot;
          }
          return {
            ...prev,
            profile: nextProfile,
            ...(remoteProfile?.courseProgress ? { courseProgress: nextCourse } : {}),
          };
        });
      }

      const remoteCases = await fetchUserCasesFromSupabase(user.id);
      if (active && remoteCases && remoteCases.length > 0) {
        setState((prev) => ({
          ...prev,
          cases: remoteCases,
        }));
      }
    };

    void getCurrentAuthSession().then(({ user }) => hydrateAuthAndPrivateData(user));
    const unsubscribe = onAuthChange((user) => {
      void hydrateAuthAndPrivateData(user);
    });

    // Warm 24h cached static authority_routes once on boot
    void fetchAuthorityRoutes();

    // Fetch public community reports strictly from sanitized view / RPC (30s stale cache, cap 50)
    void fetchCommunityReports({
      radiusMeters: null,
      fallbackReports: [],
    }).then((res) => {
      if (active && res.source === 'supabase' && res.reports.length > 0) {
        setState((prev) => ({
          ...prev,
          communityReports: res.reports.map(hydrateCommunityReport),
        }));
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Debounced (>= 2.5s) differential profile sync: sends ONLY changed fields to Supabase
  useEffect(() => {
    if (!isSupabaseConfigured || !authUser?.id || dataMode === 'demo') return;
    const timer = window.setTimeout(() => {
      const fullRow = serializeProfileRow(state.profile, state.courseProgress);
      const nextSerialized: Record<string, string> = {};
      for (const [k, v] of Object.entries(fullRow)) {
        nextSerialized[k] = JSON.stringify(v ?? null);
      }

      const prevSnapshot = lastSyncedProfileJsonRef.current;
      let changedFields: Partial<Omit<DbProfileRow, 'id' | 'updated_at'>> | undefined;
      if (prevSnapshot) {
        const diff: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fullRow)) {
          if (prevSnapshot[k] !== nextSerialized[k]) {
            diff[k] = v;
          }
        }
        if (Object.keys(diff).length === 0) {
          return; // Nothing changed — skip DB write completely!
        }
        changedFields = diff as Partial<Omit<DbProfileRow, 'id' | 'updated_at'>>;
      }

      void syncProfileToSupabase({
        userId: authUser.id,
        profile: state.profile,
        courseProgress: state.courseProgress,
        changedFields,
      }).then((ok) => {
        if (ok) {
          lastSyncedProfileJsonRef.current = nextSerialized;
        }
      });
    }, PROFILE_SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [authUser?.id, dataMode, state.profile, state.courseProgress]);

  // Automatically transition any expired 24-hour accumulation bundle to 'dispatched'
  useEffect(() => {
    const checkExpired = () => {
      const now = Date.now();
      setState((prev) => {
        let changed = false;
        const nextReports = prev.communityReports.map((r) => {
          if (r.dispatchStatus === 'dispatched') return r;
          const dispatchMs = Date.parse(r.dispatchAt);
          if (Number.isFinite(dispatchMs) && now >= dispatchMs) {
            changed = true;
            return {
              ...r,
              dispatchStatus: 'dispatched' as const,
              dispatchedAt: r.dispatchedAt || new Date(dispatchMs).toISOString(),
              verification:
                r.verification === 'Officially confirmed incident'
                  ? r.verification
                  : ('Dispatched to authority' as const),
            };
          }
          return r;
        });
        return changed ? { ...prev, communityReports: nextReports } : prev;
      });
    };
    checkExpired();
    const id = window.setInterval(checkExpired, 15000);
    return () => window.clearInterval(id);
  }, []);

  // Apply Senior Mode root class, Theme attribute & RTL for Urdu
  useEffect(() => {
    const root = document.documentElement;
    if (state.profile.seniorMode) {
      root.classList.add('senior-mode');
    } else {
      root.classList.remove('senior-mode');
    }
    root.dir = state.profile.languageCode === 'ur' ? 'rtl' : 'ltr';
    root.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [state.profile.seniorMode, state.profile.languageCode, theme]);

  const setTheme = useCallback((next: 'dark' | 'light') => {
    setThemeState(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage errors
    }
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, theme: next },
    }));
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3400);
  }, []);

  /**
   * Anti-gaming protective points engine:
   * - Never rewards losing money.
   * - Enforces daily caps on repeatable actions.
   */
  const awardPoints = useCallback(
    (
      action: string,
      pts: number,
      dailyCap: number | null,
      statIncrement?: keyof Profile['stats'],
      label?: string
    ) => {
      let awarded = false;
      setState((prev) => {
        const today = getTodayKey();
        const todayMap = prev.profile.dailyCounts[today] ?? {};
        const count = todayMap[action] ?? 0;

        const nextStats = { ...prev.profile.stats };
        if (statIncrement) nextStats[statIncrement] = (nextStats[statIncrement] ?? 0) + 1;

        if (dailyCap !== null && count >= dailyCap) {
          return {
            ...prev,
            profile: { ...prev.profile, stats: nextStats },
          };
        }

        awarded = true;
        return {
          ...prev,
          profile: {
            ...prev.profile,
            points: prev.profile.points + pts,
            stats: nextStats,
            dailyCounts: {
              ...prev.profile.dailyCounts,
              [today]: { ...todayMap, [action]: count + 1 },
            },
          },
        };
      });
      if (awarded && label) {
        showToast(`+${pts} Jagrik Points — ${label}`);
      } else if (!awarded && dailyCap !== null && label) {
        showToast(`${label} (daily points cap reached — protective action logged)`);
      }
    },
    [showToast]
  );

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    []
  );

  const addCase = useCallback(
    (newCase: CyberCase, communityReportToAdd?: CommunityReport) => {
      let mergedIntoExisting = false;
      let mergedTargetAuthority = '';
      setState((prev) => {
        let nextReports = prev.communityReports;
        if (communityReportToAdd) {
          const match = findMatchingActiveBundle(prev.communityReports, {
            scamType: communityReportToAdd.scamType,
            coarseArea: communityReportToAdd.coarseArea,
            pincode: communityReportToAdd.pincode,
            identifier:
              communityReportToAdd.reportedIdentifier || communityReportToAdd.numberOrHandle,
          });
          if (match) {
            mergedIntoExisting = true;
            mergedTargetAuthority = match.targetAuthority;
            nextReports = prev.communityReports.map((r) => {
              if (r.id !== match.id) return r;
              const nextCount = Math.max(1, r.accumulatedReports ?? r.independentReports) + 1;
              const nextEvidenceCount =
                (r.evidenceCount ?? 0) + (communityReportToAdd.evidenceCount ?? 0);
              const nextPreviews = [
                ...(r.blurredEvidencePreviews ?? []),
                ...(communityReportToAdd.blurredEvidencePreviews ?? []),
              ].slice(0, 5);
              return {
                ...r,
                accumulatedReports: nextCount,
                independentReports: nextCount,
                evidenceCount: nextEvidenceCount,
                blurredEvidencePreviews:
                  nextPreviews.length > 0 ? nextPreviews : r.blurredEvidencePreviews,
                // Keep original windowStartedAt & dispatchAt intact!
                lat: r.lat ?? communityReportToAdd.lat,
                lng: r.lng ?? communityReportToAdd.lng,
                city: r.city ?? communityReportToAdd.city,
                reportedIdentifier:
                  r.reportedIdentifier || communityReportToAdd.reportedIdentifier,
                numberOrHandle: r.numberOrHandle || communityReportToAdd.numberOrHandle,
              };
            });
          } else {
            nextReports = [hydrateCommunityReport(communityReportToAdd), ...prev.communityReports];
          }
        }
        return {
          ...prev,
          cases: [newCase, ...prev.cases],
          communityReports: nextReports,
        };
      });
      awardPoints('prepare_report', 20, 3, 'reportsPrepared', 'Complaint draft prepared');
      if (mergedIntoExisting) {
        showToast(
          `Merged into existing active 24h bundle for ${mergedTargetAuthority} (timer preserved).`
        );
      }
      if (newCase.acknowledgementNumber) {
        awardPoints('ack_bonus', 10, 3, 'followUpsRecorded', 'Official acknowledgement recorded');
      }
      if (isSupabaseConfigured) {
        void submitReportRecord({
          newCase,
          communityReport: communityReportToAdd,
          userId: authUser?.id || null,
        });
      }
    },
    [awardPoints, showToast, authUser?.id]
  );

  const updateCase = useCallback((caseId: string, updater: (c: CyberCase) => CyberCase) => {
    setState((prev) => ({
      ...prev,
      cases: prev.cases.map((c) => (c.id === caseId ? updater(c) : c)),
    }));
  }, []);

  const addEvidenceToCase = useCallback(
    (caseId: string, item: CyberCase['evidence'][number]) => {
      let rejectedForLimit = false;
      setState((prev) => ({
        ...prev,
        cases: prev.cases.map((c) => {
          if (c.id !== caseId) return c;
          if (c.evidence.length >= MAX_EVIDENCE_FILES_PER_CASE) {
            rejectedForLimit = true;
            return c;
          }
          return {
            ...c,
            evidence: [item, ...c.evidence],
            events: [
              ...c.events,
              {
                id: `ev-${Date.now()}`,
                caseId,
                dayLabel: 'Today',
                title: 'Evidence added to vault',
                detail: `${item.label} (${item.redactedPreview ? 'redacted preview' : 'original'}).`,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                type: 'evidence',
              },
            ],
          };
        }),
      }));
      if (rejectedForLimit) {
        showToast(`Maximum ${MAX_EVIDENCE_FILES_PER_CASE} evidence files allowed per case.`);
        return;
      }
      awardPoints('evidence_upload', 5, 3, 'evidenceUploaded', 'Evidence secured in vault');
      if (isSupabaseConfigured && authUser?.id) {
        void uploadEvidenceRecord({ userId: authUser.id, caseId, item });
      }
    },
    [awardPoints, authUser?.id, showToast]
  );

  const deleteEvidenceFromCase = useCallback((caseId: string, evidenceId: string) => {
    setState((prev) => ({
      ...prev,
      cases: prev.cases.map((c) =>
        c.id === caseId
          ? { ...c, evidence: c.evidence.filter((e) => e.id !== evidenceId) }
          : c
      ),
    }));
    showToast('Evidence file removed from your private vault.');
  }, [showToast]);

  const toggleEvidenceBlur = useCallback((caseId: string, evidenceId: string) => {
    setState((prev) => ({
      ...prev,
      cases: prev.cases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              evidence: c.evidence.map((e) =>
                e.id === evidenceId
                  ? {
                      ...e,
                      blurSensitive: !(e.blurSensitive ?? e.redactedPreview),
                      redactedPreview: !(e.blurSensitive ?? e.redactedPreview),
                    }
                  : e
              ),
            }
          : c
      ),
    }));
  }, []);

  const corroborateReport = useCallback(
    (reportId: string) => {
      let already = false;
      setState((prev) => ({
        ...prev,
        communityReports: prev.communityReports.map((r) => {
          if (r.id !== reportId) return r;
          if (r.userSupported) {
            already = true;
            return r;
          }
          const nextCount = Math.max(1, r.accumulatedReports ?? r.independentReports) + 1;
          return {
            ...r,
            accumulatedReports: nextCount,
            independentReports: nextCount,
            userSupported: true,
            // Preserve existing windowStartedAt and dispatchAt untouched!
            verification:
              r.verification === 'Officially confirmed incident' ||
              r.dispatchStatus === 'dispatched'
                ? r.verification
                : ('Accumulating 24h bundle' as const),
          };
        }),
      }));
      if (!already) {
        awardPoints('corroborate', 5, 3, 'corroborationsMade', 'Added to 24h report bundle');
        if (isSupabaseConfigured) {
          const target = state.communityReports.find((r) => r.id === reportId);
          const nextCount = target
            ? Math.max(1, target.accumulatedReports ?? target.independentReports) + 1
            : 2;
          void corroborateReportRecord({
            reportId,
            userId: authUser?.id || null,
            nextCount,
          });
        }
      }
    },
    [awardPoints, authUser?.id, state.communityReports]
  );

  const fastForwardReportDispatch = useCallback(
    (reportId: string) => {
      const nowMs = Date.now();
      let authorityName = 'authority';
      setState((prev) => ({
        ...prev,
        communityReports: prev.communityReports.map((r) => {
          if (r.id !== reportId) return r;
          authorityName = r.targetAuthority || r.routedAuthority || 'authority';
          return {
            ...r,
            windowStartedAt: new Date(nowMs - 25 * 60 * 60 * 1000).toISOString(),
            dispatchAt: new Date(nowMs - 60 * 1000).toISOString(),
            dispatchStatus: 'dispatched' as const,
            dispatchedAt: new Date(nowMs).toISOString(),
            verification:
              r.verification === 'Officially confirmed incident'
                ? r.verification
                : ('Dispatched to authority' as const),
          };
        }),
      }));
      showToast(`DEMO: 24h window fast-forwarded — bundle routed to ${authorityName}.`);
    },
    [showToast]
  );

  const submitDispute = useCallback(
    (dispute: Omit<DisputeRecord, 'id' | 'submittedAt'>) => {
      setState((prev) => ({
        ...prev,
        disputes: [
          {
            ...dispute,
            id: `disp-${Date.now()}`,
            submittedAt: new Date().toISOString(),
          },
          ...prev.disputes,
        ],
      }));
      showToast('Dispute / takedown request logged for review (illustrative local queue).');
      if (isSupabaseConfigured) {
        void submitDisputeRecord({ dispute, userId: authUser?.id || null });
      }
    },
    [showToast, authUser?.id]
  );

  const addFamilyMember = useCallback(
    (member: Omit<FamilyLink, 'id' | 'status' | 'addedAt'>) => {
      setState((prev) => ({
        ...prev,
        familyLinks: [
          {
            ...member,
            id: `fam-${Date.now()}`,
            status: 'accepted',
            addedAt: new Date().toISOString().slice(0, 10),
          },
          ...prev.familyLinks,
        ],
      }));
      awardPoints('family_alert', 5, 2, 'familyAlertsSent', 'Family Circle updated');
    },
    [awardPoints]
  );

  const removeFamilyMember = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      familyLinks: prev.familyLinks.filter((m) => m.id !== id),
    }));
  }, []);

  const addChatMessage = useCallback((msg: ChatMessage) => {
    setState((prev) => ({
      ...prev,
      chatHistory: [...prev.chatHistory, msg],
    }));
  }, []);

  const clearChatHistory = useCallback(() => {
    setState((prev) => ({ ...prev, chatHistory: DEFAULT_CHAT }));
    showToast('Help chat history cleared.');
  }, [showToast]);

  const logUnanswered = useCallback((question: string) => {
    setState((prev) => ({
      ...prev,
      unansweredLogs: [
        { id: `uq-${Date.now()}`, question, timestamp: new Date().toISOString() },
        ...prev.unansweredLogs,
      ],
    }));
  }, []);

  const clearAllEvidence = useCallback(() => {
    setState((prev) => ({
      ...prev,
      cases: prev.cases.map((c) => ({ ...c, evidence: [] })),
    }));
    showToast('All stored evidence previews deleted.');
  }, [showToast]);

  const exportUserData = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jagrikone-export-${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported your JagrikONE data as JSON.');
  }, [state, showToast]);

  const markCourseLessonWatched = useCallback((lessonId: string) => {
    setState((prev) => {
      if (prev.courseProgress.watchedIds.includes(lessonId)) return prev;
      return {
        ...prev,
        courseProgress: {
          ...prev.courseProgress,
          watchedIds: [...prev.courseProgress.watchedIds, lessonId],
        },
      };
    });
  }, []);

  const toggleCourseLessonComplete = useCallback(
    (lessonId: string) => {
      let toastMsg: string | null = null;
      setState((prev) => {
        const alreadyCompleted = prev.courseProgress.completedIds.includes(lessonId);
        const nextCompletedIds = alreadyCompleted
          ? prev.courseProgress.completedIds.filter((id) => id !== lessonId)
          : [...prev.courseProgress.completedIds, lessonId];

        let bonusPts = 0;
        let nextRewarded = prev.courseProgress.rewardedIds;
        let nextGradAwarded = prev.courseProgress.graduateBonusAwarded;

        if (!alreadyCompleted) {
          if (!prev.courseProgress.rewardedIds.includes(lessonId)) {
            bonusPts += 10;
            nextRewarded = [...prev.courseProgress.rewardedIds, lessonId];
            toastMsg = '+10 Jagrik Points — Course lesson completed!';
          } else {
            toastMsg = 'Lesson marked complete.';
          }

          if (nextCompletedIds.length >= 5 && !prev.courseProgress.graduateBonusAwarded) {
            bonusPts += 50;
            nextGradAwarded = true;
            toastMsg =
              'Badge Unlocked: Cyber Safety Graduate (CG)! +60 Jagrik Points (+50 graduate bonus).';
          }
        } else {
          toastMsg = 'Lesson marked incomplete.';
        }

        return {
          ...prev,
          profile: {
            ...prev.profile,
            points: prev.profile.points + bonusPts,
            stats: {
              ...prev.profile.stats,
              courseLessonsCompleted: nextCompletedIds.length,
            },
          },
          courseProgress: {
            ...prev.courseProgress,
            completedIds: nextCompletedIds,
            rewardedIds: nextRewarded,
            graduateBonusAwarded: nextGradAwarded,
          },
        };
      });
      if (toastMsg) showToast(toastMsg);
    },
    [showToast]
  );

  const refreshCommunityReports = useCallback(
    async (params?: {
      userLat?: number | null;
      userLng?: number | null;
      radiusMeters?: number | null;
      force?: boolean;
    }) => {
      if (!isSupabaseConfigured || getEffectiveDataMode() === 'demo') return;
      const res = await fetchCommunityReports({
        userLat: params?.userLat,
        userLng: params?.userLng,
        radiusMeters: params?.radiusMeters ?? null,
        fallbackReports: [],
        force: params?.force,
      });
      if (res.source === 'supabase' && !res.fromCache && res.reports.length > 0) {
        setState((prev) => ({
          ...prev,
          communityReports: res.reports.map(hydrateCommunityReport),
        }));
      }
    },
    []
  );

  const signInEmailOtp = useCallback(
    async (email: string) => {
      const res = await signInWithEmailOtp(email);
      if (res.ok) {
        showToast('Magic sign-in link sent to your email.');
      } else {
        showToast(res.error || 'Could not send magic link.');
      }
      return res;
    },
    [showToast]
  );

  const signInGoogleOAuth = useCallback(async () => {
    const res = await signInWithGoogle();
    if (!res.ok) {
      showToast(res.error || 'Google sign-in unavailable.');
    }
    return res;
  }, [showToast]);

  const signInPassword = useCallback(
    async (email: string, password: string) => {
      const res = await signInWithPassword(email, password);
      if (res.ok) {
        if (res.user) {
          setAuthUser(res.user);
          setState((prev) => ({
            ...prev,
            profile: {
              ...prev.profile,
              ...(res.user?.displayName ? { alias: res.user.displayName } : {}),
              ...(res.user?.coarseArea ? { coarseArea: res.user.coarseArea } : {}),
              authMethod: 'email',
            },
          }));
        }
        showToast('Signed in successfully.');
      }
      return res;
    },
    [showToast]
  );

  const signUpPassword = useCallback(
    async (params: {
      email: string;
      password: string;
      fullName: string;
      coarseArea?: string;
    }) => {
      const res = await signUpWithPassword(params);
      if (res.ok) {
        setState((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            alias: params.fullName.trim(),
            ...(params.coarseArea?.trim() ? { coarseArea: params.coarseArea.trim() } : {}),
            authMethod: 'email',
          },
        }));
        if (res.needsEmailConfirm) {
          showToast('Check your inbox to confirm your email, then sign in.');
        } else {
          if (res.user) setAuthUser(res.user);
          setNeedsOnboarding(true);
          showToast(`Welcome to JagrikONE, ${params.fullName.trim()}.`);
        }
      }
      return res;
    },
    [showToast]
  );

  const resetPassword = useCallback(
    async (email: string) => {
      const res = await resetPasswordForEmail(email);
      if (res.ok) {
        showToast('Password reset link sent to your email.');
      }
      return res;
    },
    [showToast]
  );

  const completeDemoAuth = useCallback(
    (params: { alias: string; coarseArea?: string; isNewAccount?: boolean }) => {
      const cleanAlias = params.alias.trim() || 'Citizen';
      const demoKey = cleanAlias.toLowerCase();
      const onboardedMap = readDemoOnboardedMap();
      const shouldOnboard = Boolean(params.isNewAccount && !onboardedMap[demoKey]);
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          alias: cleanAlias,
          ...(params.coarseArea?.trim() ? { coarseArea: params.coarseArea.trim() } : {}),
          onboardingCompleted: !shouldOnboard,
          theme,
          authMethod: 'email',
        },
      }));
      setNeedsOnboarding(shouldOnboard);
      showToast(`Welcome, ${cleanAlias} (Demo Mode).`);
    },
    [showToast, theme]
  );

  const completeOnboarding = useCallback(() => {
    setNeedsOnboarding(false);
    setState((prev) => {
      markDemoOnboarded(prev.profile.alias);
      return {
        ...prev,
        profile: {
          ...prev.profile,
          theme,
          onboardingCompleted: true,
        },
      };
    });
  }, [theme]);

  const skipOnboarding = useCallback(() => {
    setNeedsOnboarding(false);
    setState((prev) => {
      markDemoOnboarded(prev.profile.alias);
      return {
        ...prev,
        profile: {
          ...prev.profile,
          theme,
          onboardingCompleted: true,
        },
      };
    });
  }, [theme]);

  const signOutAccount = useCallback(async () => {
    await signOutSupabase();
    lastSyncedProfileJsonRef.current = null;
    setAuthUser(null);
    setNeedsOnboarding(false);
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, authMethod: 'guest' },
    }));
    showToast('Signed out — continuing in local demo mode.');
  }, [showToast]);

  return {
    ...state,
    toast,
    authUser,
    dataMode,
    theme,
    setTheme,
    needsOnboarding,
    completeOnboarding,
    skipOnboarding,
    isSupabaseConfigured,
    showToast,
    awardPoints,
    updateProfile,
    addCase,
    updateCase,
    addEvidenceToCase,
    deleteEvidenceFromCase,
    toggleEvidenceBlur,
    corroborateReport,
    fastForwardReportDispatch,
    submitDispute,
    addFamilyMember,
    removeFamilyMember,
    addChatMessage,
    clearChatHistory,
    logUnanswered,
    clearAllEvidence,
    exportUserData,
    markCourseLessonWatched,
    toggleCourseLessonComplete,
    refreshCommunityReports,
    signInPassword,
    signUpPassword,
    resetPassword,
    completeDemoAuth,
    signInEmailOtp,
    signInGoogleOAuth,
    signOutAccount,
  };
}
