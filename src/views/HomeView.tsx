import React, { useEffect, useMemo, useState } from 'react';
import type {
  CommunityReport,
  ContactMethod,
  CyberCase,
  DisputeRecord,
  EvidenceItem,
  NavTab,
  Profile,
  ScamCategory,
  VerificationLevel,
} from '../lib/supabaseSchema';
import { MorphingWireframe } from '../components/MorphingWireframe';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { EvidenceUploader, type DraftScreenshot } from '../components/EvidenceUploader';
import {
  IncidentLocationPicker,
  type IncidentLocationValue,
} from '../components/IncidentLocationPicker';
import { BankSelectorField, resolveAffectedBank } from '../components/BankSelectorField';
import { SlidingPillTabs } from '../components/SlidingPillTabs';
import {
  TranslatableField,
  createEmptyTranslatableField,
  fieldRequiresTranslation,
  getEffectiveFieldEnglish,
  type TranslatableFieldState,
} from '../components/TranslatableField';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from '../components/AutoTranslate';
import { DEFAULT_LOCALITY, resolveCoarseCoords } from '../lib/geo';
import {
  ReportDetailDrawer,
  isMoneyLostRange,
  type SelectedReportTarget,
} from '../components/ReportDetailDrawer';
import { AUTHORITY_ROUTES, selectAuthorityRoute } from '../data/authorityRoutes';
import {
  detectAndScrubSecrets,
  detectScriptLanguageCode,
  evaluateSeverity,
  redactPiiForCommunity,
} from '../services/ai';
import {
  TWENTY_FOUR_HOURS_MS,
  extractIdentifierCandidate,
  formatCountdown,
  getAccumulatedCount,
  getElapsedProgressPct,
  getTargetAuthority,
  resolveDispatchStatus,
  resolveShortAuthorityLabel,
} from '../lib/dispatch';

interface HomeViewProps {
  profile: Profile;
  cases: CyberCase[];
  communityReports: CommunityReport[];
  fallbackCenter?: { lat: number; lng: number };
  onSelectTab: (tab: NavTab) => void;
  onOpenEmergency: (affectedBank?: string) => void;
  onCreateCase: (newCase: CyberCase, communityReport?: CommunityReport) => void;
  onCorroborate: (reportId: string) => void;
  onFastForwardDispatch?: (reportId: string) => void;
  onSubmitDispute: (dispute: Omit<DisputeRecord, 'id' | 'submittedAt'>) => void;
  onReportSimilar: (category: ScamCategory, contactMethod: ContactMethod) => void;
  showToast: (msg: string) => void;
}

const CONTACT_METHODS: ContactMethod[] = [
  'Phone call',
  'SMS',
  'WhatsApp',
  'Email',
  'Social media',
  'Website / QR',
];

const CATEGORIES: ScamCategory[] = [
  'Fake bank KYC',
  'Digital arrest',
  'Task & job scams',
  'Fake electricity-bill SMS',
  'Prize & lottery',
  'Fake customer-care numbers',
  'QR-code payment tricks',
  'Investment schemes',
  'Loan-app harassment',
  'Other / Unsure',
];

const LOSS_RANGES = ['Under ₹1,000', '₹1,000–₹10,000', '₹10,000–₹50,000', '₹50,000+'];

type ReportsWorkspaceTab = 'all' | 'mine' | 'new';
type AllReportsFilter = 'all' | 'accumulating' | 'dispatched' | 'money_lost';

export function HomeView({
  profile,
  cases,
  communityReports,
  fallbackCenter = DEFAULT_LOCALITY,
  onSelectTab,
  onOpenEmergency,
  onCreateCase,
  onCorroborate,
  onFastForwardDispatch,
  onSubmitDispute,
  onReportSimilar,
  showToast,
}: HomeViewProps) {
  const [reportsTab, setReportsTab] = useState<ReportsWorkspaceTab>('all');
  const [allFilter, setAllFilter] = useState<AllReportsFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3 | 4>(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Store ID + kind so drawer always reflects live 24h bundle updates
  const [selectedRef, setSelectedRef] = useState<
    { kind: 'community'; id: string } | { kind: 'mine'; id: string } | null
  >(null);

  const { t } = useLanguage();
  // Quick Report Composer State
  const [descField, setDescField] = useState<TranslatableFieldState>(createEmptyTranslatableField);
  const [askedField, setAskedField] = useState<TranslatableFieldState>(createEmptyTranslatableField);
  const [contactMethod, setContactMethod] = useState<ContactMethod>('SMS');
  const [category, setCategory] = useState<ScamCategory>('Fake electricity-bill SMS');
  const [moneyLost, setMoneyLost] = useState(false);
  const [lossRange, setLossRange] = useState('No loss');
  const [selectedBank, setSelectedBank] = useState('');
  const [customBank, setCustomBank] = useState('');
  const [shareAnonymously, setShareAnonymously] = useState<boolean>(
    profile.privacy.optInCommunityShare
  );
  const [screenshots, setScreenshots] = useState<DraftScreenshot[]>([]);
  const [allowBlurredPublicPreview, setAllowBlurredPublicPreview] = useState(false);
  const [approved, setApproved] = useState(false);
  const [location, setLocation] = useState<IncidentLocationValue>({
    mode: 'detect',
    area: '',
    city: '',
    pincode: '',
    lat: null,
    lng: null,
    accuracy: null,
  });

  const description = descField.original;
  const whatWasAskedInput = askedField.original;

  const voice = useVoiceInput({
    languageCode: profile.languageCode,
    currentText: descField.original,
    onCommitText: (nextText) => {
      setDescField((prev) => ({ ...prev, original: nextText, confirmed: false }));
    },
    onVoiceCommit: ({ langCode }) => {
      setDescField((prev) => ({ ...prev, voiceLang: langCode, confirmed: false }));
    },
  });

  const askedVoice = useVoiceInput({
    languageCode: profile.languageCode,
    currentText: askedField.original,
    onCommitText: (nextText) => {
      setAskedField((prev) => ({ ...prev, original: nextText, confirmed: false }));
    },
    onVoiceCommit: ({ langCode }) => {
      setAskedField((prev) => ({ ...prev, voiceLang: langCode, confirmed: false }));
    },
  });

  const descRequiresTranslation = fieldRequiresTranslation(descField, profile.languageCode);
  const askedRequiresTranslation = fieldRequiresTranslation(askedField, profile.languageCode);
  const anyTranslationRequired = descRequiresTranslation || askedRequiresTranslation;
  const dispatchBlockedByTranslation =
    (descRequiresTranslation && !descField.confirmed) ||
    (askedRequiresTranslation && !askedField.confirmed);

  const detectedLanguageCode =
    descField.voiceLang && descField.voiceLang !== 'en'
      ? descField.voiceLang
      : detectScriptLanguageCode(descField.original, profile.languageCode);

  const displayName = profile.alias.trim() || t('common.citizen');

  const severityResult = evaluateSeverity({
    moneyLost,
    whenHappened: moneyLost ? 'Under 1 hour (Golden Hour)' : 'Today',
    sharedCredentials: /otp|pin|password|anydesk|teamviewer/i.test(
      `${descField.original} ${descField.translated} ${askedField.original} ${askedField.translated}`
    ),
    vulnerableAffected: profile.seniorMode,
  });

  const route = selectAuthorityRoute({
    category,
    moneyLost,
    contactMethod,
    description,
  });

  const filteredCommunityReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return communityReports.filter((r) => {
      const ds = resolveDispatchStatus(r, nowMs);
      if (allFilter === 'accumulating' && ds !== 'accumulating') return false;
      if (allFilter === 'dispatched' && ds !== 'dispatched') return false;
      if (allFilter === 'money_lost' && !isMoneyLostRange(r.lossRange)) return false;
      if (q) {
        const haystack = `${r.scamType} ${r.contactMethod} ${r.coarseArea} ${r.pincode} ${r.whatWasAsked} ${r.targetAuthority || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [communityReports, allFilter, searchQuery, nowMs]);

  const activeDetailTarget: SelectedReportTarget | null = useMemo(() => {
    if (!selectedRef) return null;
    if (selectedRef.kind === 'community') {
      const found = communityReports.find((r) => r.id === selectedRef.id);
      return found ? { kind: 'community', report: found } : null;
    }
    const foundCase = cases.find((c) => c.id === selectedRef.id);
    return foundCase ? { kind: 'mine', cyberCase: foundCase } : null;
  }, [selectedRef, communityReports, cases]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      showToast('Describe briefly what happened before preparing your report.');
      return;
    }
    if (dispatchBlockedByTranslation) {
      showToast(t('home.translateBlockMsg'));
      return;
    }
    if (location.mode === 'manual' && (!location.area.trim() || !location.city.trim())) {
      showToast('Please enter your area/locality and city before submitting.');
      return;
    }
    if (location.pincode && !/^\d{6}$/.test(location.pincode)) {
      showToast('Please enter a valid 6-digit pincode or leave it blank.');
      return;
    }
    if (!approved) {
      showToast('Please tick the citizen approval box before saving your report.');
      return;
    }

    const effectiveInput = getEffectiveFieldEnglish(descField, profile.languageCode);
    const effectiveAsked = getEffectiveFieldEnglish(askedField, profile.languageCode);
    const { hasSecret, scrubbed } = detectAndScrubSecrets(effectiveInput);
    if (hasSecret) {
      showToast('Sensitive digits (OTP/PIN/card) were redacted automatically.');
    }

    const resolvedBank = moneyLost ? resolveAffectedBank(selectedBank, customBank) : undefined;
    if (severityResult.severity === 'CRITICAL') {
      onOpenEmergency(resolvedBank);
    }

    const resolvedArea = location.area.trim() || profile.coarseArea || 'India (coarse area)';
    const resolvedCity = location.city.trim() || undefined;
    const resolvedPincode = location.pincode.trim() || profile.pincode || '000000';
    const coarseCoords = resolveCoarseCoords({
      lat: location.lat,
      lng: location.lng,
      area: resolvedArea,
      city: resolvedCity || '',
      pincode: resolvedPincode,
      fallbackCenter,
    });

    const now = new Date().toISOString();
    const caseId = `case-${Date.now()}`;
    const finalLossRange = moneyLost ? lossRange : 'No loss';
    const askedText =
      effectiveAsked ||
      (/otp|pin|password|anydesk|teamviewer/i.test(scrubbed)
        ? 'OTP, PIN, or remote-access app requested'
        : moneyLost
        ? 'Immediate payment / transfer requested'
        : 'Suspicious link click or urgent callback requested');

    const newCase: CyberCase = {
      id: caseId,
      title: `${category} — ${contactMethod}`,
      category,
      contactMethod,
      summary: scrubbed,
      originalDescription: anyTranslationRequired ? description.trim() : undefined,
      originalLanguage: anyTranslationRequired ? detectedLanguageCode : undefined,
      translationConfirmed: anyTranslationRequired ? true : undefined,
      coarseArea: resolvedArea,
      city: resolvedCity,
      pincode: resolvedPincode,
      lat: coarseCoords.lat,
      lng: coarseCoords.lng,
      severity: severityResult.severity,
      severityReason: severityResult.reason,
      status: 'Awaiting citizen action',
      moneyLost,
      lossRange: finalLossRange,
      affectedBank: resolvedBank,
      whenHappened: 'Today',
      sharedCredentials: /otp|pin|password|anydesk|teamviewer/i.test(
        `${scrubbed} ${askedText}`
      ),
      vulnerableAffected: profile.seniorMode,
      recommendedRouteId: route.id,
      filedAt: now,
      shareToCommunity: shareAnonymously,
      events: [
        {
          id: `ev-${Date.now()}`,
          caseId,
          dayLabel: 'Day 0',
          title: 'Report prepared via Home quick workspace',
          detail: `Severity: ${severityResult.severity}. Routed authority: ${route.primaryAuthority}.${
            shareAnonymously ? ' Anonymized copy added to All Reports as Anonymous Citizen.' : ''
          }`,
          timestamp: 'Just now',
          type: 'status',
        },
      ],
      evidence: screenshots.map((s): EvidenceItem => ({
        id: s.id,
        caseId,
        label: s.label,
        type: 'screenshot',
        redactedPreview: s.blurSensitive,
        blurSensitive: s.blurSensitive,
        sizeBytes: s.sizeBytes,
        uploadedAt: s.uploadedAt,
        dataUrl: s.dataUrl,
      })),
      stages: [
        { stageNumber: 1, status: 'active' },
        { stageNumber: 2, status: 'upcoming' },
        { stageNumber: 3, status: 'upcoming' },
        {
          stageNumber: 4,
          status: 'upcoming',
          publicAccountabilityChoice: 'pending',
          publicAccountabilityDraft: `Factual public log: A redacted ${category} report awaits formal status update after 14 days. Personal details are removed and no individuals are named.`,
        },
        { stageNumber: 5, status: 'upcoming' },
        { stageNumber: 6, status: 'upcoming' },
      ],
      draftText: `TO: ${route.primaryAuthority}\nPORTAL: ${route.portalUrl}\nCATEGORY: ${category}\nCONTACT METHOD: ${contactMethod}\nFINANCIAL LOSS: ${finalLossRange}${resolvedBank ? `\n${t('bank.draftLabel')}: ${resolvedBank}` : ''}\n\nSUMMARY:\n${scrubbed}`,
    };

    let communityReport: CommunityReport | undefined;
    if (shareAnonymously) {
      const redactedDesc = redactPiiForCommunity(scrubbed, profile.alias).redacted;
      const redactedAsked = redactPiiForCommunity(askedText, profile.alias).redacted;
      const startMs = Date.now();
      const shortAuth = resolveShortAuthorityLabel({
        category,
        moneyLost,
        contactMethod,
        description: scrubbed,
      });
      const extractedId = extractIdentifierCandidate(scrubbed);
      communityReport = {
        id: `rep-anon-${startMs}`,
        scamType: category,
        contactMethod,
        whatWasAsked: redactedAsked,
        redactedSummary: redactedDesc,
        lossRange: finalLossRange,
        coarseArea: resolvedArea,
        city: resolvedCity,
        pincode: resolvedPincode,
        lat: coarseCoords.lat,
        lng: coarseCoords.lng,
        windowLabel: '24h bundle',
        independentReports: 1,
        accumulatedReports: 1,
        windowStartedAt: new Date(startMs).toISOString(),
        dispatchAt: new Date(startMs + TWENTY_FOUR_HOURS_MS).toISOString(),
        dispatchStatus: 'accumulating',
        targetAuthority: shortAuth,
        reportedIdentifier: extractedId,
        numberOrHandle: extractedId,
        verification: 'Accumulating 24h bundle',
        severity: severityResult.severity,
        severityReason: severityResult.reason,
        routedAuthority: route.primaryAuthority,
        evidenceCount: screenshots.length,
        blurredEvidencePreviews:
          allowBlurredPublicPreview && screenshots.length > 0
            ? screenshots.map((s) => ({
                id: s.id,
                label: 'Redacted screenshot preview',
                uploadedAt: s.uploadedAt,
                dataUrl: s.dataUrl,
              }))
            : undefined,
        createdAt: now.slice(0, 10),
        isIllustrative: false,
      };
    }

    onCreateCase(newCase, communityReport);
    setDescField(createEmptyTranslatableField());
    setAskedField(createEmptyTranslatableField());
    setMoneyLost(false);
    setLossRange('No loss');
    setSelectedBank('');
    setCustomBank('');
    setScreenshots([]);
    setAllowBlurredPublicPreview(false);
    setApproved(false);
    setLocation({
      mode: 'detect',
      area: '',
      city: '',
      pincode: '',
      lat: null,
      lng: null,
      accuracy: null,
    });
    setReportsTab(shareAnonymously ? 'all' : 'mine');
    setMobileStep(1);
    if (shareAnonymously) {
      showToast(
        'Saved to My Reports (private) and added immediately to All Reports (24h accumulation bundle).'
      );
    }
  };

  const severityBadgeClass = (sev: CyberCase['severity']) =>
    sev === 'CRITICAL'
      ? 'bg-danger text-on-danger'
      : sev === 'HIGH'
      ? 'bg-warn text-on-primary'
      : sev === 'MEDIUM'
      ? 'bg-primary text-on-primary'
      : 'bg-safe text-on-safe';

  const verificationBadgeClass = (level: VerificationLevel) =>
    level === 'Officially confirmed incident'
      ? 'bg-primary text-on-primary'
      : level === 'Dispatched to authority'
      ? 'bg-safe text-on-safe'
      : level === 'Accumulating 24h bundle'
      ? 'bg-dark-elevated border border-primary/40 text-primary'
      : 'bg-dark-elevated border border-dark-outline text-dark-muted';

  return (
    <div className="view-enter flex flex-col">
      {/* Preserved Senior Mode Simplified Trigger */}
      {profile.seniorMode && (
        <section className="p-gutter-lg bg-dark-card border-b border-primary/50 flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-mono-sm text-primary uppercase">
              {t('home.seniorActive')}
            </span>
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="font-label text-label-sm text-dark-muted underline hover:text-primary"
            >
              {t('home.changeInProfile')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenEmergency()}
            className="w-full min-h-14 p-gutter-md rounded-sm bg-danger-surface border-2 border-danger text-on-danger-surface font-title text-title-lg flex items-center justify-between gap-3"
          >
            <span>{t('home.seniorCallBtn')}</span>
            <span
              className="material-symbols-outlined text-headline-md text-danger shrink-0"
              aria-hidden="true"
            >
              call
            </span>
          </button>
        </section>
      )}

      {/* Preserved Architectural Hero Strip (Full spacious scale on md/lg+, compact strictly on mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-dark-outline min-w-0">
        <section className="lg:col-span-8 px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 lg:border-r border-dark-outline flex flex-col justify-center gap-1.5 md:gap-gutter-sm relative overflow-hidden min-w-0">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2 md:gap-6 lg:gap-10 min-w-0">
            <div className="flex flex-col gap-1.5 sm:gap-2.5 md:gap-3.5 max-w-2xl reveal-stagger w-full min-w-0">
              {/* Top Greeting Pill + Compact Mobile MorphingWireframe (44×44 on < md) */}
              <div className="flex items-start justify-between gap-2.5 min-w-0">
                <div className="flex flex-col gap-1.5 md:gap-3 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 md:gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectTab('profile')}
                      className="inline-flex items-center gap-1.5 md:gap-2 w-fit max-w-full px-2.5 py-1 md:px-3.5 md:py-1.5 rounded-full bg-dark-elevated border border-primary/45 hover:border-primary transition-colors duration-200 active:scale-[0.98]"
                    >
                      <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                      <span className="font-label text-[11px] md:text-label-md text-dark-on-surface truncate">
                        {t('common.hello')} <span className="text-primary">{displayName}</span>
                      </span>
                    </button>

                    <span className="hidden sm:inline-flex items-center gap-1.5 w-fit px-3 py-1.5 rounded-full bg-dark-card border border-dark-outline font-mono text-[11px] md:text-mono-sm text-dark-muted whitespace-nowrap">
                      <span
                        className="material-symbols-outlined text-label-md text-primary shrink-0"
                        aria-hidden="true"
                      >
                        lock
                      </span>
                      <span>{t('common.lockBadge')}</span>
                    </span>
                  </div>

                  <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface text-balance">
                    {t('hero.homeTitle')}
                  </h1>
                </div>

                <div className="md:hidden shrink-0 pt-0.5">
                  <MorphingWireframe size={44} compact />
                </div>
              </div>

              <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.4] md:leading-[1.55] text-dark-muted max-w-prose line-clamp-1 sm:line-clamp-none">
                {t('hero.homeSub')}
              </p>
            </div>

            {/* Tablet & Desktop Full 200×200 Vertex-Morphing Wireframe */}
            <div className="hidden md:flex items-center justify-center shrink-0">
              <MorphingWireframe size={200} />
            </div>
          </div>
        </section>

        {/* Preserved Critical Red 1930 Emergency Panel */}
        <button
          type="button"
          onClick={() => onOpenEmergency()}
          className="hidden lg:flex group lg:col-span-4 text-left bg-danger-surface text-on-danger-surface px-6 lg:px-8 py-5 lg:py-6 flex-col justify-between gap-4 hover:opacity-95 transition-opacity duration-200 min-w-0"
        >
          <div className="w-full flex items-center justify-between">
            <span className="px-2.5 py-1 rounded-sm bg-danger text-on-danger font-mono text-mono-sm uppercase">
              {t('hero.criticalBadge')}
            </span>
            <span
              className="material-symbols-outlined text-headline-md text-danger"
              aria-hidden="true"
            >
              emergency
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-on-danger-surface">
              {t('hero.lostMoneyTitle')}
            </h2>
            <p className="font-body text-body-md text-on-danger-surface/90">
              {t('hero.lostMoneyDesc')}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-label text-label-lg text-on-danger-surface">
            <span>{t('hero.openEmergency')}</span>
            <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
              north_east
            </span>
          </span>
        </button>

        {/* Mobile Slim Single-Line Critical 1930 Strip */}
        <button
          type="button"
          onClick={() => onOpenEmergency()}
          className="flex lg:hidden w-full text-left bg-danger-surface text-on-danger-surface border-t border-danger px-3.5 py-2.5 items-center justify-between gap-2 active:opacity-90 transition-opacity"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded-sm bg-danger text-on-danger font-mono text-[10px] tracking-[0.05em] font-semibold uppercase shrink-0">
              {t('hero.criticalBadge')}
            </span>
            <span className="font-title text-[12.5px] font-semibold text-on-danger-surface truncate">
              · {t('hero.mobileLostMoney')}
            </span>
          </div>
          <span
            className="material-symbols-outlined text-[18px] text-danger shrink-0"
            aria-hidden="true"
          >
            emergency
          </span>
        </button>
      </div>

      {/* REPORTS-ONLY WORKSPACE */}
      <section className="flex flex-col flex-1">
        {/* Tabs Bar: Mobile (< sm) = zero-scroll 1-row [All | Mine] + [+ New]; Desktop (>= sm) = full 3-tab [All Reports | My Reports | + New Report] */}
        <div className="px-3 py-2 sm:px-6 sm:py-3.5 md:px-8 lg:px-10 md:py-4 border-b border-dark-outline bg-dark-card w-full min-w-0">
          {/* Mobile-only (< sm) single-row tabs + always-visible + New button */}
          <div className="flex sm:hidden items-center justify-between gap-2 w-full min-w-0">
            {reportsTab === 'new' ? (
              <>
                <button
                  type="button"
                  onClick={() => setReportsTab('all')}
                  className="h-9 px-3 rounded-full bg-dark-elevated border border-dark-outline hover:border-primary text-dark-on-surface font-label text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    arrow_back
                  </span>
                  <span>Back to Reports</span>
                </button>
                <span className="font-mono text-[10px] tracking-[0.05em] uppercase text-primary truncate">
                  {t('home.tabNew')}
                </span>
              </>
            ) : (
              <>
                <SlidingPillTabs
                  size="sm"
                  ariaLabel="Reports workspace mobile"
                  activeId={reportsTab}
                  onChange={(id) => setReportsTab(id as ReportsWorkspaceTab)}
                  className="min-w-0 shrink"
                  items={[
                    { id: 'all', label: 'All', count: communityReports.length },
                    { id: 'mine', label: 'Mine', count: cases.length },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => {
                    setReportsTab('new');
                    setMobileStep(1);
                  }}
                  className="bg-primary text-on-primary h-9 px-3 rounded-full text-[12px] font-semibold shrink-0 inline-flex items-center gap-1 whitespace-nowrap hover:bg-lime-soft active:scale-[0.97] transition-all"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    add
                  </span>
                  <span className="min-[400px]:hidden">New</span>
                  <span className="hidden min-[400px]:inline">New Report</span>
                </button>
              </>
            )}
          </div>

          {/* Tablet & Desktop (>= sm) full spacious 3-tab Sliding Oval Pill Switcher Bar */}
          <div className="hidden sm:flex items-center justify-between gap-4 w-full min-w-0">
            <SlidingPillTabs
              size="md"
              ariaLabel="Reports workspace"
              activeId={reportsTab}
              onChange={(id) => {
                setReportsTab(id as ReportsWorkspaceTab);
                if (id === 'new') setMobileStep(1);
              }}
              items={[
                { id: 'all', label: t('home.tabAll'), count: communityReports.length },
                { id: 'mine', label: t('home.tabMine'), count: cases.length },
                { id: 'new', label: t('home.tabNew'), icon: 'add', accent: true },
              ]}
            />

            <button
              type="button"
              onClick={() => onSelectTab('report')}
              className="group inline-flex items-center gap-1.5 font-mono text-[11.5px] md:text-mono-sm text-primary hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t('home.fullWizardLink')}</span>
              <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
                north_east
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: ALL REPORTS (Strictly Anonymized Public Community Reports) */}
        {reportsTab === 'all' && (
          <div className="flex flex-col flex-1 bg-dark-surface">
            {/* Compact Sliding Oval Filter Chips (mobile) / Full spacious pills (sm+) + Search Bar */}
            <div className="px-3 py-2 sm:px-6 md:px-8 lg:px-10 md:py-3 border-b border-dark-outline bg-dark-card/60 flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-4 min-w-0">
              <div className="sm:hidden">
                <SlidingPillTabs
                  size="xs"
                  ariaLabel="Filter community reports mobile"
                  activeId={allFilter}
                  onChange={(id) => setAllFilter(id as AllReportsFilter)}
                  className="w-fit max-w-full"
                  items={[
                    { id: 'all', label: 'All' },
                    { id: 'accumulating', label: '24h' },
                    { id: 'dispatched', label: 'Sent' },
                    { id: 'money_lost', label: 'Loss' },
                  ]}
                />
              </div>

              <div className="hidden sm:block">
                <SlidingPillTabs
                  size="sm"
                  ariaLabel="Filter community reports"
                  activeId={allFilter}
                  onChange={(id) => setAllFilter(id as AllReportsFilter)}
                  items={[
                    { id: 'all', label: t('home.filterAll') },
                    { id: 'accumulating', label: t('home.filterAccum') },
                    { id: 'dispatched', label: t('home.filterDispatched') },
                    { id: 'money_lost', label: t('home.filterMoneyLost') },
                  ]}
                />
              </div>

              <div className="relative w-full md:w-72">
                <span
                  className="material-symbols-outlined text-[16px] md:text-title-md text-dark-muted absolute left-2.5 md:left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('home.searchPlaceholder')}
                  aria-label="Search community reports"
                  className="w-full h-9 md:h-11 pl-8 md:pl-9 pr-3 py-2 md:py-2.5 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[13px] md:text-[14.5px] focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            {/* Anonymized Reports List */}
            <div className="px-3 py-2.5 sm:px-6 sm:py-4 md:px-8 md:py-6 lg:px-10 lg:py-6 flex flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] md:text-[11.5px] tracking-[0.04em] text-dark-muted">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="material-symbols-outlined text-[13px] md:text-label-md text-primary shrink-0"
                    aria-hidden="true"
                  >
                    shield_lock
                  </span>
                  <span className="truncate">
                    {t('home.anonBanner')}
                  </span>
                </span>
                <span className="tabular-nums shrink-0">
                  {filteredCommunityReports.length}/{communityReports.length}
                </span>
              </div>

              {filteredCommunityReports.length === 0 ? (
                <div className="p-6 sm:p-gutter-xl rounded-sm bg-dark-card border border-dark-outline text-center flex flex-col items-center gap-gutter-sm">
                  <p className="font-body text-body-md text-dark-muted">
                    No anonymized reports match your current filter or search.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAllFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-11 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md active:scale-[0.98]"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4 lg:gap-5">
                  {filteredCommunityReports.map((rep) => {
                    const lost = isMoneyLostRange(rep.lossRange);
                    const safeSnippet = redactPiiForCommunity(
                      rep.redactedSummary || rep.whatWasAsked,
                      profile.alias
                    ).redacted;
                    const ds = resolveDispatchStatus(rep, nowMs);
                    const authLabel = getTargetAuthority(rep);
                    const accCount = getAccumulatedCount(rep);
                    const pct = getElapsedProgressPct(rep, nowMs);
                    const countdown = formatCountdown(rep.dispatchAt, nowMs);
                    const evCount = rep.evidenceCount ?? 0;
                    const sevChip: CyberCase['severity'] =
                      rep.severity || (lost ? 'CRITICAL' : 'MEDIUM');
                    const shortArea =
                      rep.city && !rep.coarseArea.toLowerCase().includes(rep.city.toLowerCase())
                        ? `${rep.coarseArea}, ${rep.city}`
                        : rep.coarseArea;
                    return (
                      <article
                        key={rep.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedRef({ kind: 'community', id: rep.id })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedRef({ kind: 'community', id: rep.id });
                          }
                        }}
                        className="group relative overflow-hidden text-left p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline hover:border-primary/70 hover:bg-dark-elevated/40 transition-colors cursor-pointer flex flex-col justify-between gap-1.5 sm:gap-3 md:gap-4 active:scale-[0.99]"
                      >
                        <div className="flex flex-col gap-1.5 sm:gap-2 md:gap-2.5">
                          {/* Line 1: Scam Type + Severity pill (left) + 24h timer / Sent chip (right on mobile) */}
                          <div className="flex items-center justify-between gap-1.5 md:gap-2 min-w-0">
                            <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded-sm bg-dark-elevated border border-dark-outline font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary truncate">
                                {rep.scamType}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-sm font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] uppercase shrink-0 ${severityBadgeClass(
                                  sevChip
                                )}`}
                              >
                                {sevChip}
                              </span>
                            </div>
                            <span
                              className={`sm:hidden px-1.5 py-0.5 rounded-sm font-mono text-[10px] tracking-[0.03em] tabular-nums shrink-0 ${
                                ds === 'dispatched'
                                  ? 'bg-safe-surface text-on-safe-surface border border-safe/40'
                                  : 'bg-dark-surface text-dark-muted border border-dark-outline'
                              }`}
                            >
                              {ds === 'dispatched' ? 'Sent' : countdown.replace(/\s+left$/i, '')}
                            </span>
                          </div>

                          {/* Line 2: Compact 2-line summary */}
                          <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] leading-[1.4] md:leading-[1.55] text-dark-on-card/95 line-clamp-2">
                            <AutoTranslate text={safeSnippet} />
                          </p>

                          {/* Line 3 (Mobile compact): Anonymous · Area/Pincode · X bundled */}
                          <div className="flex sm:hidden items-center justify-between gap-2 font-label text-[11px] leading-[1.35] text-dark-muted min-w-0">
                            <span className="truncate">
                              Anonymous · {shortArea} ({rep.pincode}) · {accCount} bundled
                            </span>
                            {evCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 shrink-0 font-mono text-[10px]">
                                <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                                  visibility_off
                                </span>
                                <span>{evCount}</span>
                              </span>
                            )}
                          </div>

                          {/* Row 3 (Desktop sm+): Anonymous Citizen + Area/Pincode */}
                          <div className="hidden sm:flex items-center justify-between gap-2 font-label text-[12px] text-dark-muted min-w-0">
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <span
                                className="material-symbols-outlined text-[14px] text-primary"
                                aria-hidden="true"
                              >
                                shield_lock
                              </span>
                              <span>{t('home.anonCitizen')}</span>
                            </span>
                            <span className="truncate text-right">
                              {shortArea} ({rep.pincode})
                            </span>
                          </div>
                        </div>

                        {/* Thin 2px progress bar along bottom edge on mobile */}
                        <div className="sm:hidden absolute bottom-0 left-0 right-0 h-[2px] bg-dark-outline/70">
                          <div
                            className={`h-full transition-[width] duration-500 ${
                              ds === 'dispatched' ? 'bg-safe' : 'bg-primary'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {/* Row 4 (Desktop sm+): 24h accumulation progress bar + compact status line */}
                        <div className="hidden sm:flex flex-col gap-1.5 pt-2 border-t border-dark-outline">
                          <div className="w-full h-[2px] bg-dark-outline overflow-hidden rounded-full">
                            <div
                              className={`h-full transition-[width] duration-500 ${
                                ds === 'dispatched' ? 'bg-safe' : 'bg-primary'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums min-w-0">
                            <span className="text-dark-muted truncate">
                              {ds === 'dispatched' ? (
                                <span className="text-safe">
                                  {t('home.sentTo')} {authLabel} · {accCount} bundled
                                </span>
                              ) : (
                                <>
                                  {countdown} · {accCount} bundled →{' '}
                                  <span className="text-dark-on-surface">{authLabel}</span>
                                </>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-primary shrink-0">
                              {evCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-dark-muted">
                                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                                    visibility_off
                                  </span>
                                  <span>{evCount}</span>
                                </span>
                              )}
                              <span>{t('home.inspect')}</span>
                              <span
                                className="material-symbols-outlined text-[16px] cta-arrow"
                                aria-hidden="true"
                              >
                                north_east
                              </span>
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MY REPORTS (Private User Reports Only) */}
        {reportsTab === 'mine' && (
          <div className="p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl flex flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5 bg-dark-surface flex-1">
            {cases.length === 0 ? (
              <div className="p-4 sm:p-gutter-xl rounded-sm bg-dark-card border border-dark-outline text-center flex flex-col items-center gap-2.5 sm:gap-gutter-sm">
                <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] text-dark-muted">
                  No private reports saved yet. Use + New Report to prepare your first draft.
                </p>
                <button
                  type="button"
                  onClick={() => setReportsTab('new')}
                  className="h-9 md:h-11 px-4 rounded-sm bg-primary text-on-primary font-label text-[12.5px] md:text-[14px] font-semibold"
                >
                  Start New Report
                </button>
              </div>
            ) : (
              <div className="divide-y divide-dark-outline border border-dark-outline rounded-sm bg-dark-card">
                {cases.map((c) => {
                  const matched =
                    AUTHORITY_ROUTES.find((r) => r.id === c.recommendedRouteId) ||
                    AUTHORITY_ROUTES[0];
                  return (
                    <article
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedRef({ kind: 'mine', id: c.id })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRef({ kind: 'mine', id: c.id });
                        }
                      }}
                      className="group p-3 sm:p-4 md:p-5 lg:p-6 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 md:gap-4 lg:gap-5 hover:bg-dark-elevated/40 transition-colors cursor-pointer"
                    >
                      <div className="flex flex-col gap-1 sm:gap-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-safe-surface border border-safe/60 font-mono text-[10px] sm:text-[11px] text-on-safe-surface">
                            <span
                              className="material-symbols-outlined text-[12px] sm:text-label-sm text-safe"
                              aria-hidden="true"
                            >
                              lock_person
                            </span>
                            <span>You (private to you)</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-sm font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] ${severityBadgeClass(
                              c.severity
                            )}`}
                          >
                            {c.severity}
                          </span>
                          <span className="px-2 py-0.5 sm:px-2.5 rounded-full bg-dark-elevated border border-primary/40 font-mono text-[10px] md:text-[11.5px] text-primary">
                            {c.status}
                          </span>
                          {c.shareToCommunity && (
                            <span className="font-mono text-[10px] sm:text-[11px] text-dark-muted">
                              · Shared anonymously in All Reports
                            </span>
                          )}
                        </div>
                        <h3 className="font-title text-[13.5px] sm:text-title-lg font-semibold text-dark-on-card truncate">
                          {c.title}
                        </h3>
                        <div className="flex flex-wrap gap-x-2.5 sm:gap-x-3 gap-y-0.5 font-mono text-[10.5px] md:text-[11.5px] text-dark-muted">
                          <span>{c.category}</span>
                          <span>·</span>
                          <span>Routed: {matched.primaryAuthority}</span>
                          <span>·</span>
                          <span>Filed: {c.filedAt.slice(0, 10)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTab('cases');
                          }}
                          className="group/btn inline-flex items-center gap-1.5 min-h-10 px-4 rounded-sm bg-dark-elevated border border-dark-outline text-primary font-label text-label-md hover:border-primary whitespace-nowrap"
                        >
                          <span>View in My Cases</span>
                          <span
                            className="material-symbols-outlined text-title-md cta-arrow"
                            aria-hidden="true"
                          >
                            north_east
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: + NEW REPORT (4-step calm wizard on mobile, full composer on md+) */}
        {reportsTab === 'new' && (
          <form
            onSubmit={handleQuickSubmit}
            className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline flex-1"
          >
            <div className="lg:col-span-8 p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl bg-dark-surface flex flex-col gap-3 sm:gap-gutter-md pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {/* Mobile 4-step progress bar (hidden on md+) */}
              <div className="md:hidden flex flex-col gap-1.5">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.05em] text-dark-muted uppercase">
                  <span className="text-primary">Step {mobileStep} of 4</span>
                  <span>
                    {mobileStep === 1
                      ? 'What happened'
                      : mobileStep === 2
                      ? 'Money & Urgency'
                      : mobileStep === 3
                      ? 'Location & Evidence'
                      : 'Review & Dispatch'}
                  </span>
                </div>
                <div className="w-full h-[2px] bg-dark-outline overflow-hidden">
                  <div
                    className="h-full bg-primary transition-[width] duration-300"
                    style={{ width: `${mobileStep * 25}%` }}
                  />
                </div>
              </div>

              {/* STEP 1: What happened */}
              <div className={`${mobileStep === 1 ? 'flex' : 'hidden'} md:flex flex-col gap-4`}>
                <TranslatableField
                  id="home-report-desc"
                  label={t('home.describeLabel')}
                  placeholder={t('home.describePlaceholder')}
                  rows={4}
                  multiline
                  state={descField}
                  activeLangCode={profile.languageCode}
                  onChange={setDescField}
                  voice={voice}
                  onConfirmedToast={() =>
                    showToast('English translation confirmed for authority dispatch.')
                  }
                />

                <TranslatableField
                  id="home-report-asked"
                  label={t('home.askedLabel')}
                  placeholder={t('home.askedPlaceholder')}
                  multiline={false}
                  state={askedField}
                  activeLangCode={profile.languageCode}
                  onChange={setAskedField}
                  voice={askedVoice}
                  onConfirmedToast={() =>
                    showToast('English translation confirmed for authority dispatch.')
                  }
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="home-report-method"
                      className="font-label text-label-sm text-dark-muted"
                    >
                      Contact method
                    </label>
                    <select
                      id="home-report-method"
                      value={contactMethod}
                      onChange={(e) => setContactMethod(e.target.value as ContactMethod)}
                      className="py-2 md:py-2.5 px-3 md:h-11 rounded-sm bg-dark-card text-dark-on-surface border border-dark-outline font-body text-[13px] md:text-[14.5px] focus:border-primary focus:outline-none"
                    >
                      {CONTACT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="home-report-cat"
                      className="font-label text-label-sm text-dark-muted"
                    >
                      Category hint
                    </label>
                    <select
                      id="home-report-cat"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ScamCategory)}
                      className="py-2 md:py-2.5 px-3 md:h-11 rounded-sm bg-dark-card text-dark-on-surface border border-dark-outline font-body text-[13px] md:text-[14.5px] focus:border-primary focus:outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* STEP 2: Money & Urgency */}
              <div className={`${mobileStep === 2 ? 'flex' : 'hidden'} md:flex flex-col gap-3`}>
                <span className="font-label text-label-sm text-dark-muted">Was money lost?</span>
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMoneyLost(false);
                      setLossRange('No loss');
                      setSelectedBank('');
                      setCustomBank('');
                    }}
                    className={`h-9 md:h-11 px-4 md:px-6 rounded-sm border font-label text-[12.5px] md:text-[14px] font-semibold transition-colors active:scale-[0.98] ${
                      !moneyLost
                        ? 'bg-safe text-on-safe border-safe font-semibold'
                        : 'bg-dark-card border-dark-outline text-dark-on-card'
                    }`}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoneyLost(true);
                      if (lossRange === 'No loss') setLossRange(LOSS_RANGES[1]);
                    }}
                    className={`h-9 md:h-11 px-4 md:px-6 rounded-sm border font-label text-[12.5px] md:text-[14px] font-semibold transition-colors active:scale-[0.98] ${
                      moneyLost
                        ? 'bg-danger text-on-danger border-danger font-semibold'
                        : 'bg-dark-card border-dark-outline text-dark-on-card'
                    }`}
                  >
                    Yes
                  </button>
                  {moneyLost && (
                    <select
                      aria-label="Approximate loss range"
                      value={lossRange}
                      onChange={(e) => setLossRange(e.target.value)}
                      className="col-span-2 sm:flex-1 py-2 md:py-2.5 px-3 md:h-11 rounded-sm bg-dark-card text-dark-on-surface border border-danger font-body text-[13px] md:text-[14.5px]"
                    >
                      {LOSS_RANGES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {moneyLost && (
                  <BankSelectorField
                    idPrefix="home-report"
                    selectedBank={selectedBank}
                    customBank={customBank}
                    onSelectBank={setSelectedBank}
                    onCustomBankChange={setCustomBank}
                  />
                )}

                {/* Mobile inline live severity preview */}
                <div className="md:hidden p-3.5 rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-dark-muted uppercase">
                      Live Severity
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-sm font-mono text-[11px] ${severityBadgeClass(
                        severityResult.severity
                      )}`}
                    >
                      {severityResult.severity}
                    </span>
                  </div>
                  <p className="font-body text-[13px] text-dark-on-card leading-snug">
                    {severityResult.reason}
                  </p>
                </div>
              </div>

              {/* STEP 3: Location & Evidence */}
              <div className={`${mobileStep === 3 ? 'flex' : 'hidden'} md:flex flex-col gap-4`}>
                <IncidentLocationPicker
                  idPrefix="home-loc"
                  value={location}
                  onChange={setLocation}
                />

                <EvidenceUploader
                  items={screenshots}
                  compact
                  showPublicPreviewToggle={shareAnonymously}
                  allowBlurredPublicPreview={allowBlurredPublicPreview}
                  onAllowBlurredPublicPreviewChange={setAllowBlurredPublicPreview}
                  onAddItems={(newItems) => setScreenshots((prev) => [...prev, ...newItems].slice(0, 5))}
                  onRemoveItem={(id) => setScreenshots((prev) => prev.filter((s) => s.id !== id))}
                  onToggleBlurItem={(id) =>
                    setScreenshots((prev) =>
                      prev.map((s) => (s.id === id ? { ...s, blurSensitive: !s.blurSensitive } : s))
                    )
                  }
                  onError={showToast}
                />
              </div>

              {/* STEP 4: Review & Dispatch */}
              <div className={`${mobileStep === 4 ? 'flex' : 'hidden'} md:flex flex-col gap-3`}>
                {/* Opt-in Anonymized Community Sharing */}
                <button
                  type="button"
                  onClick={() => setShareAnonymously((v) => !v)}
                  className="p-3 rounded-sm bg-dark-card border border-dark-outline flex items-start gap-2.5 text-left min-h-11"
                >
                  <span
                    className="material-symbols-outlined text-primary shrink-0"
                    aria-hidden="true"
                  >
                    {shareAnonymously ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="font-label text-[13px] sm:text-label-sm text-dark-muted leading-snug">
                    Also post an anonymized summary in{' '}
                    <strong className="text-dark-on-card">All Reports</strong> as{' '}
                    <strong className="text-primary">Anonymous Citizen</strong>. Your name/alias ({displayName}), exact address, and OTP/account/UPI digits are automatically redacted.
                  </span>
                </button>

                {/* Citizen Approval Gate */}
                <button
                  type="button"
                  onClick={() => setApproved((v) => !v)}
                  className="p-3 rounded-sm bg-dark-card border border-dark-outline flex items-start gap-2.5 text-left min-h-11"
                >
                  <span
                    className="material-symbols-outlined text-primary shrink-0"
                    aria-hidden="true"
                  >
                    {approved ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="font-label text-[13px] sm:text-label-sm text-dark-muted leading-snug">
                    Citizen approval: Save this draft into my private{' '}
                    <strong className="text-dark-on-card">My Reports</strong> list first. JagrikONE never submits anything to an authority without my review.
                  </span>
                </button>

                <div className="flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={dispatchBlockedByTranslation}
                    className="group w-full sm:w-fit h-10 md:h-12 px-5 sm:px-6 rounded-sm bg-primary text-on-primary font-label text-[12.5px] md:text-[15px] font-semibold hover:bg-lime-soft disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    <span>
                      {severityResult.severity === 'CRITICAL'
                        ? 'Open 1930 & Save Report Draft'
                        : 'Save Report Draft'}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[16px] sm:text-title-md ${
                        dispatchBlockedByTranslation ? '' : 'cta-arrow'
                      }`}
                      aria-hidden="true"
                    >
                      {dispatchBlockedByTranslation ? 'lock' : 'north_east'}
                    </span>
                  </button>
                  {dispatchBlockedByTranslation && (
                    <p className="inline-flex items-start gap-1.5 font-label text-[11px] sm:text-label-sm text-primary">
                      <span
                        className="material-symbols-outlined text-label-md shrink-0 mt-0.5"
                        aria-hidden="true"
                      >
                        lock
                      </span>
                      <span>
                        {t('home.translateBlockMsg')}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* Mobile Wizard Back / Next Navigation */}
              <div className="md:hidden flex items-center justify-between gap-2.5 pt-2 border-t border-dark-outline">
                <button
                  type="button"
                  disabled={mobileStep === 1}
                  onClick={() => setMobileStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
                  className="h-9 px-3.5 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-[12.5px] font-semibold disabled:opacity-40 active:scale-[0.98]"
                >
                  ← Back
                </button>
                {mobileStep < 4 && (
                  <button
                    type="button"
                    onClick={() => setMobileStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4))}
                    className="flex-1 h-9 px-4 rounded-sm bg-primary text-on-primary font-label text-[12.5px] font-semibold active:scale-[0.98]"
                  >
                    Next →
                  </button>
                )}
              </div>
            </div>

            {/* Right: Live Severity & Authority Route Preview */}
            <aside className="lg:col-span-4 p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl bg-dark-card flex flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5">
              <div className="p-3 sm:p-4 md:p-5 rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-1.5 sm:gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm text-dark-muted uppercase">
                    Severity Check
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-sm font-mono text-mono-sm ${severityBadgeClass(
                      severityResult.severity
                    )}`}
                  >
                    {severityResult.severity}
                  </span>
                </div>
                <p className="font-body text-body-md text-dark-on-card">
                  {severityResult.reason}
                </p>
              </div>

              <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2">
                <span className="font-mono text-mono-sm text-primary uppercase">
                  Routed Authority Preview
                </span>
                <h3 className="font-title text-title-md text-dark-on-surface">
                  {route.primaryAuthority}
                </h3>
                {route.secondaryAuthority && (
                  <span className="font-label text-label-sm text-dark-muted">
                    Also: {route.secondaryAuthority}
                  </span>
                )}
                <p className="font-body text-body-md text-dark-muted">{route.guidance}</p>
                <a
                  href={route.portalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-mono-sm text-primary hover:underline pt-1"
                >
                  <span>{route.portalLabel}</span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    open_in_new
                  </span>
                </a>
              </div>

              <div className="p-gutter-md rounded-sm bg-dark-elevated/50 border border-primary/30 flex flex-col gap-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-primary uppercase">
                  <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                    shield_lock
                  </span>
                  <span>Strict Anonymity Guarantee</span>
                </span>
                <p className="font-label text-label-sm text-dark-muted">
                  Even if you opt into sharing, your report appears publicly solely as{' '}
                  <strong className="text-dark-on-surface">Anonymous Citizen</strong> at coarse area/pincode level ({profile.coarseArea} · {profile.pincode}).
                </p>
              </div>
            </aside>
          </form>
        )}
      </section>

      {/* Architectural Report Detail Slide-over Drawer */}
      <ReportDetailDrawer
        target={activeDetailTarget}
        userAlias={displayName}
        userCoarseArea={profile.coarseArea}
        userPincode={profile.pincode}
        onClose={() => setSelectedRef(null)}
        onCorroborate={onCorroborate}
        onFastForwardDispatch={onFastForwardDispatch}
        onCheckSimilar={() => onSelectTab('check')}
        onReportSimilar={onReportSimilar}
        onOpenEmergency={onOpenEmergency}
        onOpenMyCases={() => onSelectTab('cases')}
        onSubmitDispute={onSubmitDispute}
      />
    </div>
  );
}
