import React, { useEffect, useMemo, useState } from 'react';
import type { ContactMethod, NavTab, ScamCategory } from './lib/supabaseSchema';
import { useJagrikStore } from './store/useJagrikStore';
import { useLanguage } from './i18n/LanguageContext';
import { checkServiceHealth } from './services/ai';
import { HeaderNav } from './components/HeaderNav';
import { LoadingScreen } from './components/LoadingScreen';
import { EmergencyPanel } from './components/EmergencyPanel';
import { LanguageModal } from './components/LanguageModal';
import {
  PermissionsModal,
  PERMS_PROMPTED_KEY,
  queryDevicePermissions,
} from './components/PermissionsModal';
import { HomeView } from './views/HomeView';
import { CheckView } from './views/CheckView';
import { ReportView } from './views/ReportView';
import { CasesView } from './views/CasesView';
import { NearbyScamsView } from './views/NearbyScamsView';
import { ThreatMapView, type RadiusScope } from './views/ThreatMapView';
import { DEFAULT_LOCALITY, type DemoLocality, haversineMeters } from './lib/geo';
import { AwarenessView } from './views/AwarenessView';
import { ProcedureView } from './views/ProcedureView';
import { HelpView } from './views/HelpView';
import { AboutView } from './views/AboutView';
import { ProfileView } from './views/ProfileView';
import { AuthView } from './views/AuthView';
import { OnboardingView } from './views/OnboardingView';

const GUEST_MODE_KEY = 'jagrikone_guest_mode';

const DELHI_REF_LAT = 28.6304;
const DELHI_REF_LNG = 77.2177;
const DELHI_REPORT_IDS = new Set([
  'rep-elec-delhi',
  'rep-cp-qr',
  'rep-cp-kyc',
  'rep-mandi-care',
  'rep-karol-task',
  'rep-south-invest',
]);

type GpsState = {
  status: 'idle' | 'requesting' | 'granted' | 'denied' | 'error';
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  errorMessage: string | null;
};

const INITIAL_GPS_STATE: GpsState = {
  status: 'idle',
  lat: null,
  lng: null,
  accuracy: null,
  errorMessage: null,
};

export default function App() {
  const store = useJagrikStore();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [loaderRunId] = useState(0);
  const [guestMode, setGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [gpsState, setGpsState] = useState<GpsState>(INITIAL_GPS_STATE);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergencyBank, setEmergencyBank] = useState<string | undefined>(undefined);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [loadingDone, setLoadingDone] = useState(false);
  const [permsModalOpen, setPermsModalOpen] = useState(false);
  const permsAutoCheckedRef = React.useRef(false);

  const openEmergency = (bankName?: string) => {
    setEmergencyBank(typeof bankName === 'string' && bankName.trim() ? bankName.trim() : undefined);
    setEmergencyOpen(true);
  };
  const [tabPreset, setTabPreset] = useState<string | undefined>(undefined);
  const [mapScope, setMapScope] = useState<RadiusScope>('500m');
  const [centerLocality, setCenterLocality] = useState<DemoLocality>(DEFAULT_LOCALITY);
  const [reportPrefill, setReportPrefill] = useState<{
    description?: string;
    category?: ScamCategory;
    contactMethod?: ContactMethod;
    moneyLost?: boolean;
    whenHappened?: string;
  } | null>(null);

  const { lang, setLang, t } = useLanguage();

  // Keep LanguageContext (dir + lang + localStorage) synchronized with store profile
  useEffect(() => {
    if (store.profile.languageCode && store.profile.languageCode !== lang) {
      setLang(store.profile.languageCode);
    }
  }, [store.profile.languageCode, lang, setLang]);

  // One-time boot service health check logged to console for diagnostics
  useEffect(() => {
    let active = true;
    void checkServiceHealth().then((report) => {
      if (active) {
        console.info('[JagrikONE Service Health]', report);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Refresh nearby/all public reports from Supabase RPC when scope or GPS changes
  useEffect(() => {
    if (!store.isSupabaseConfigured) return;
    void store.refreshCommunityReports({
      userLat: gpsState.status === 'granted' ? gpsState.lat : null,
      userLng: gpsState.status === 'granted' ? gpsState.lng : null,
      radiusMeters: mapScope === '500m' ? 500 : null,
    });
  }, [
    store.isSupabaseConfigured,
    store.refreshCommunityReports,
    mapScope,
    gpsState.status,
    gpsState.lat,
    gpsState.lng,
  ]);

  const handleRequestGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState({
        status: 'error',
        lat: null,
        lng: null,
        accuracy: null,
        errorMessage: 'Geolocation is not supported in this browser. Choose a demo locality instead.',
      });
      return;
    }

    setGpsState((prev) => ({ ...prev, status: 'requesting', errorMessage: null }));

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsState({
          status: 'granted',
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy ?? null,
          errorMessage: null,
        });
        setMapScope('500m');
        store.showToast('Precise location locked for the 500m map view (stays on your device).');
      },
      (err) => {
        if (err.code === 1) {
          setGpsState({
            status: 'denied',
            lat: null,
            lng: null,
            accuracy: null,
            errorMessage:
              'Location permission was denied or blocked by the browser/preview frame. Allow location access or choose an area/pincode below.',
          });
        } else {
          setGpsState({
            status: 'error',
            lat: null,
            lng: null,
            accuracy: null,
            errorMessage:
              err.code === 3
                ? 'Location request timed out. Try again or choose an area/pincode below.'
                : 'Unable to determine your location right now. Try again or choose an area/pincode below.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const effectiveLocality: DemoLocality = useMemo(() => {
    if (gpsState.status === 'granted' && gpsState.lat !== null && gpsState.lng !== null) {
      return {
        ...centerLocality,
        id: 'gps-local',
        label: 'Your approximate area (GPS)',
        pincode: gpsState.accuracy ? `±${Math.round(gpsState.accuracy)}m` : 'GPS',
        lat: gpsState.lat,
        lng: gpsState.lng,
      };
    }
    return centerLocality;
  }, [gpsState, centerLocality]);

  const effectiveCommunityReports = useMemo(() => {
    if (gpsState.status !== 'granted' || gpsState.lat === null || gpsState.lng === null) {
      return store.communityReports;
    }
    const distFromDelhi = haversineMeters(
      gpsState.lat,
      gpsState.lng,
      DELHI_REF_LAT,
      DELHI_REF_LNG
    );
    if (distFromDelhi <= 20000) {
      return store.communityReports;
    }
    const dLat = gpsState.lat - DELHI_REF_LAT;
    const dLng = gpsState.lng - DELHI_REF_LNG;
    return store.communityReports.map((r) => {
      if (DELHI_REPORT_IDS.has(r.id) && typeof r.lat === 'number' && typeof r.lng === 'number') {
        return {
          ...r,
          lat: r.lat + dLat,
          lng: r.lng + dLng,
          coarseArea: 'Illustrative example near your area',
        };
      }
      return r;
    });
  }, [gpsState, store.communityReports]);

  const handleSelectTab = (tab: NavTab, preset?: string) => {
    setTabPreset(preset);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const shouldShowAuth = !store.needsOnboarding && (showAuthScreen || (!store.authUser && !guestMode));

  // Auto-prompt Device Permissions once after Loading Screen + Onboarding + Auth
  // (skipped automatically if already prompted or if all 3 permissions are already granted)
  useEffect(() => {
    if (!loadingDone || store.needsOnboarding || shouldShowAuth || emergencyOpen) return;
    if (permsAutoCheckedRef.current) return;
    permsAutoCheckedRef.current = true;

    let alreadyPrompted = false;
    try {
      alreadyPrompted = localStorage.getItem(PERMS_PROMPTED_KEY) === '1';
    } catch {
      alreadyPrompted = false;
    }

    let cancelled = false;
    void queryDevicePermissions().then((snap) => {
      if (cancelled) return;

      // Silently lock GPS if already granted so Threat Map centers automatically
      if (
        snap.location === 'granted' &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (cancelled) return;
            setGpsState({
              status: 'granted',
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              accuracy: position.coords.accuracy ?? null,
              errorMessage: null,
            });
          },
          () => {
            // ignore silent boot lookup errors
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
        );
      }

      const allGranted =
        snap.location === 'granted' &&
        snap.camera === 'granted' &&
        snap.microphone === 'granted';

      if (allGranted) {
        try {
          localStorage.setItem(PERMS_PROMPTED_KEY, '1');
        } catch {
          // ignore storage errors
        }
        return;
      }

      if (!alreadyPrompted) {
        setPermsModalOpen(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadingDone, store.needsOnboarding, shouldShowAuth, emergencyOpen]);

  const handleContinueAsGuest = () => {
    try {
      localStorage.setItem(GUEST_MODE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setGuestMode(true);
    setShowAuthScreen(false);
  };

  const handleAuthSuccess = () => {
    try {
      localStorage.setItem(GUEST_MODE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setGuestMode(true);
    setShowAuthScreen(false);
  };

  return (
    <div className="min-h-dvh w-full overflow-x-clip flex flex-col bg-dark-surface text-dark-on-surface relative">
      {store.needsOnboarding ? (
        <OnboardingView
          userName={store.profile.alias}
          languageCode={store.profile.languageCode}
          theme={store.theme}
          onSelectLanguage={(code) => {
            setLang(code);
            store.updateProfile({ languageCode: code });
          }}
          onSelectTheme={store.setTheme}
          onOpenEmergency={() => setEmergencyOpen(true)}
          onSkip={() => {
            store.skipOnboarding();
            handleSelectTab('home');
          }}
          onComplete={() => {
            store.completeOnboarding();
            handleSelectTab('home');
          }}
        />
      ) : shouldShowAuth ? (
        <AuthView
          languageCode={store.profile.languageCode}
          isSupabaseConfigured={store.isSupabaseConfigured}
          onOpenLanguage={() => setLangModalOpen(true)}
          onOpenEmergency={() => setEmergencyOpen(true)}
          onSignInPassword={store.signInPassword}
          onSignUpPassword={store.signUpPassword}
          onSignInEmailOtp={store.signInEmailOtp}
          onResetPassword={store.resetPassword}
          onSignInGoogle={store.signInGoogleOAuth}
          onDemoAuth={store.completeDemoAuth}
          onContinueAsGuest={handleContinueAsGuest}
          onAuthSuccess={handleAuthSuccess}
        />
      ) : (
        <>
          {/* Persistent Top Architectural Bar (Single top bar on mobile — NO bottom nav bar) */}
          <HeaderNav
            activeTab={activeTab}
            languageCode={store.profile.languageCode}
            profile={store.profile}
            cases={store.cases}
            communityReports={effectiveCommunityReports}
            onSelectTab={(tab) => handleSelectTab(tab)}
            onOpenLanguage={() => setLangModalOpen(true)}
            onOpenEmergency={() => setEmergencyOpen(true)}
          />

      {/* Main Edge-to-Edge Architectural Shell */}
      <main className="w-full flex-1 flex flex-col min-w-0">
        <div key={activeTab} className="view-enter w-full flex-1 flex flex-col min-w-0">
        {activeTab === 'home' && (
          <HomeView
            profile={store.profile}
            cases={store.cases}
            communityReports={store.communityReports}
            fallbackCenter={effectiveLocality}
            onSelectTab={(tab) => handleSelectTab(tab)}
            onOpenEmergency={openEmergency}
            onCreateCase={(newCase, communityReport) =>
              store.addCase(newCase, communityReport)
            }
            onCorroborate={store.corroborateReport}
            onFastForwardDispatch={store.fastForwardReportDispatch}
            onSubmitDispute={store.submitDispute}
            onReportSimilar={(category, contactMethod) => {
              setReportPrefill({ category, contactMethod });
              handleSelectTab('report');
            }}
            showToast={store.showToast}
          />
        )}

        {activeTab === 'check' && (
          <CheckView
            languageCode={store.profile.languageCode}
            initialMode={
              tabPreset === 'qr' || tabPreset === 'url' || tabPreset === 'screenshot'
                ? tabPreset
                : 'text'
            }
            onAwardCheckPoint={() =>
              store.awardPoints('check_scam', 5, 3, 'checksCompleted', 'Scam pattern check completed')
            }
            onAwardSharePoint={() =>
              store.awardPoints('share_warning', 5, 2, 'sharesCompleted', 'Safety warning shared')
            }
            onSaveToReport={(prefill) => {
              setReportPrefill(prefill);
              handleSelectTab('report');
            }}
            onOpenEmergency={() => setEmergencyOpen(true)}
            onSelectTab={(tab) => handleSelectTab(tab)}
            showToast={store.showToast}
          />
        )}

        {activeTab === 'report' && (
          <ReportView
            languageCode={store.profile.languageCode}
            coarseArea={store.profile.coarseArea}
            pincode={store.profile.pincode}
            fallbackCenter={effectiveLocality}
            prefill={reportPrefill}
            onClearPrefill={() => setReportPrefill(null)}
            onOpenEmergency={openEmergency}
            onCreateCase={(newCase, communityReport) => {
              store.addCase(newCase, communityReport);
              handleSelectTab('cases');
            }}
            showToast={store.showToast}
          />
        )}

        {activeTab === 'cases' && (
          <CasesView
            cases={store.cases}
            onUpdateCase={store.updateCase}
            onAddEvidence={store.addEvidenceToCase}
            onDeleteEvidence={store.deleteEvidenceFromCase}
            onToggleEvidenceBlur={store.toggleEvidenceBlur}
            onOpenEmergency={openEmergency}
            onNewReport={() => handleSelectTab('report')}
            onAwardFollowUp={() =>
              store.awardPoints('follow_up', 10, 3, 'followUpsRecorded', 'Case follow-up logged')
            }
            showToast={store.showToast}
          />
        )}

        {activeTab === 'nearby' && (
          <NearbyScamsView
            reports={effectiveCommunityReports}
            scope={tabPreset === 'all' ? 'all' : tabPreset === '500m' ? '500m' : mapScope}
            onScopeChange={(next) => {
              setTabPreset(undefined);
              setMapScope(next);
            }}
            centerLocality={effectiveLocality}
            onCorroborate={store.corroborateReport}
            onSubmitDispute={store.submitDispute}
            onOpenEmergency={() => setEmergencyOpen(true)}
            onReportSimilar={(category, contactMethod) => {
              setReportPrefill({ category, contactMethod });
              handleSelectTab('report');
            }}
            onOpenThreatMap={() => handleSelectTab('map')}
            onRefresh={() =>
              store.refreshCommunityReports({
                userLat: gpsState.status === 'granted' ? gpsState.lat : null,
                userLng: gpsState.status === 'granted' ? gpsState.lng : null,
                radiusMeters: mapScope === '500m' ? 500 : null,
                force: true,
              })
            }
          />
        )}

        {activeTab === 'map' && (
          <ThreatMapView
            scope={mapScope}
            onScopeChange={setMapScope}
            centerLocality={centerLocality}
            onLocalityChange={(loc) => {
              setCenterLocality(loc);
              setGpsState(INITIAL_GPS_STATE);
            }}
            communityReports={effectiveCommunityReports}
            gpsState={gpsState}
            onRequestGps={handleRequestGps}
            onSelectTab={(tab, preset) => handleSelectTab(tab, preset)}
            theme={store.theme}
          />
        )}

        {activeTab === 'awareness' && (
          <AwarenessView
            initialSection={tabPreset}
            courseProgress={store.courseProgress}
            onWatchCourseLesson={store.markCourseLessonWatched}
            onToggleCourseLesson={store.toggleCourseLessonComplete}
            onSelectTab={(tab) => handleSelectTab(tab)}
            onAwardQuizPass={() =>
              store.awardPoints('quiz_pass', 10, 2, 'quizzesPassed', 'Quick Quiz passed (80%+)')
            }
            onAwardShare={() =>
              store.awardPoints('share_warning', 5, 2, 'sharesCompleted', 'Awareness warning copied')
            }
            showToast={store.showToast}
          />
        )}

        {activeTab === 'procedure' && (
          <ProcedureView onSelectTab={(tab) => handleSelectTab(tab)} />
        )}

        {activeTab === 'help' && (
          <HelpView
            languageCode={store.profile.languageCode}
            messages={store.chatHistory}
            onAddMessage={store.addChatMessage}
            onClearHistory={store.clearChatHistory}
            onLogUnanswered={store.logUnanswered}
            onOpenEmergency={() => setEmergencyOpen(true)}
            onSelectTab={(tab, preset) => handleSelectTab(tab, preset)}
          />
        )}

        {activeTab === 'about' && (
          <AboutView onSelectTab={(tab) => handleSelectTab(tab)} />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            profile={store.profile}
            dataMode={store.dataMode}
            isSupabaseConfigured={store.isSupabaseConfigured}
            authUser={store.authUser}
            onSignInEmailOtp={store.signInEmailOtp}
            onSignInGoogle={store.signInGoogleOAuth}
            onSignOut={store.signOutAccount}
            onOpenAuthScreen={() => setShowAuthScreen(true)}
            theme={store.theme}
            onSetTheme={store.setTheme}
            onUpdateProfile={store.updateProfile}
            onOpenLanguage={() => setLangModalOpen(true)}
            onOpenPermissions={() => setPermsModalOpen(true)}
            showToast={store.showToast}
          />
        )}
        </div>

        {/* Honest Independent Civic-Tech Footer */}
        <footer className="mt-auto w-full border-t border-dark-outline bg-dark-surface px-5 sm:px-8 lg:px-10 py-6 flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
          <p className="font-label text-label-sm text-dark-muted max-w-3xl">
            {t('common.disclaimer')}
          </p>
          <div className="flex flex-wrap items-center gap-gutter-md font-mono text-mono-sm text-dark-muted shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('procedure')}
              className="hover:text-primary"
            >
              {t('nav.procedure')}
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('about')}
              className="hover:text-primary"
            >
              {t('nav.about')}
            </button>
            <button
              type="button"
              onClick={() => setEmergencyOpen(true)}
              className="text-danger hover:underline"
            >
              {t('common.emergency1930')}
            </button>
          </div>
        </footer>
      </main>
        </>
      )}

      {/* Initial Cordon-style 000% -> 100% Loading Screen */}
      <LoadingScreen runId={loaderRunId} onHidden={() => setLoadingDone(true)} />

      {/* 100% Static Zero-AI Red Emergency 1930 Panel */}
      <EmergencyPanel
        open={emergencyOpen}
        affectedBank={emergencyBank}
        onClose={() => {
          setEmergencyOpen(false);
          setEmergencyBank(undefined);
        }}
        onPrepareCase={() => {
          setReportPrefill({
            description: 'Emergency 1930 checklist opened. Recording details calmly.',
            category: 'Fake bank KYC',
            contactMethod: 'Phone call',
            moneyLost: true,
            whenHappened: 'Under 1 hour (Golden Hour)',
          });
          handleSelectTab('report');
        }}
      />

      {/* Searchable 12-Language Modal */}
      <LanguageModal
        open={langModalOpen}
        currentCode={store.profile.languageCode}
        onSelect={(code) => {
          setLang(code);
          store.updateProfile({ languageCode: code });
          store.showToast(t('common.languageSwitched'));
        }}
        onClose={() => setLangModalOpen(false)}
      />

      {/* All-in-One Device Permissions Modal (Location + Camera + Microphone) */}
      <PermissionsModal
        open={permsModalOpen}
        onClose={(markPrompted = true) => {
          if (markPrompted) {
            try {
              localStorage.setItem(PERMS_PROMPTED_KEY, '1');
            } catch {
              // ignore storage errors
            }
          }
          setPermsModalOpen(false);
        }}
        onLocationGranted={({ lat, lng, accuracy }) => {
          setGpsState({
            status: 'granted',
            lat,
            lng,
            accuracy,
            errorMessage: null,
          });
          setMapScope('500m');
        }}
        onCompleteToast={(msg) => store.showToast(msg)}
      />

      {/* Subtle Toast Notification */}
      {store.toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 max-w-sm px-4 py-3 rounded-sm bg-dark-elevated border border-primary text-dark-on-surface font-label text-label-sm modal-enter"
        >
          {store.toast}
        </div>
      )}
    </div>
  );
}
