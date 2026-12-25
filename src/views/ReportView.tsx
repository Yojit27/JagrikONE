import React, { useEffect, useState } from 'react';
import type {
  CommunityReport,
  ContactMethod,
  CyberCase,
  ScamCategory,
} from '../lib/supabaseSchema';
import {
  AUTHORITY_ROUTES_META,
  selectAuthorityRoute,
} from '../data/authorityRoutes';
import {
  classifyIncident,
  detectAndScrubSecrets,
  detectScriptLanguageCode,
  evaluateSeverity,
  redactPiiForCommunity,
} from '../services/ai';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { EvidenceUploader, type DraftScreenshot } from '../components/EvidenceUploader';
import {
  TranslatableField,
  createEmptyTranslatableField,
  fieldRequiresTranslation,
  getEffectiveFieldEnglish,
  type TranslatableFieldState,
} from '../components/TranslatableField';
import { useLanguage } from '../i18n/LanguageContext';
import {
  IncidentLocationPicker,
  type IncidentLocationValue,
} from '../components/IncidentLocationPicker';
import { BankSelectorField, resolveAffectedBank } from '../components/BankSelectorField';
import { DEFAULT_LOCALITY, resolveCoarseCoords } from '../lib/geo';
import {
  TWENTY_FOUR_HOURS_MS,
  extractIdentifierCandidate,
  resolveShortAuthorityLabel,
} from '../lib/dispatch';
import type { EvidenceItem } from '../lib/supabaseSchema';

interface ReportViewProps {
  languageCode: string;
  coarseArea: string;
  pincode: string;
  fallbackCenter?: { lat: number; lng: number };
  prefill?: {
    description?: string;
    category?: ScamCategory;
    contactMethod?: ContactMethod;
    moneyLost?: boolean;
    whenHappened?: string;
  } | null;
  onClearPrefill: () => void;
  onOpenEmergency: (affectedBank?: string) => void;
  onCreateCase: (newCase: CyberCase, communityReport?: CommunityReport) => void;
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

const TIME_OPTIONS = [
  'Under 1 hour (Golden Hour)',
  'Today',
  'This week',
  'Earlier',
];

const LOSS_RANGES = ['₹1 – ₹1,000', '₹1,000 – ₹10,000', '₹10,000 – ₹50,000', 'Over ₹50,000', 'Prefer not to say'];

export function ReportView({
  languageCode,
  coarseArea,
  pincode,
  fallbackCenter = DEFAULT_LOCALITY,
  prefill,
  onClearPrefill,
  onOpenEmergency,
  onCreateCase,
  showToast,
}: ReportViewProps) {
  const { t } = useLanguage();
  const [step, setStep] = useState<'intake' | 'review'>('intake');
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3 | 4>(1);
  const [descField, setDescField] = useState<TranslatableFieldState>(createEmptyTranslatableField);
  const [notesField, setNotesField] = useState<TranslatableFieldState>(createEmptyTranslatableField);
  const [category, setCategory] = useState<ScamCategory>('Fake bank KYC');
  const [contactMethod, setContactMethod] = useState<ContactMethod>('Phone call');
  const [moneyLost, setMoneyLost] = useState(false);
  const [lossRange, setLossRange] = useState('No loss (₹0)');
  const [selectedBank, setSelectedBank] = useState('');
  const [customBank, setCustomBank] = useState('');
  const [whenHappened, setWhenHappened] = useState('Today');
  const [sharedCredentials, setSharedCredentials] = useState(false);
  const [vulnerableAffected, setVulnerableAffected] = useState(false);
  const [ackNumber, setAckNumber] = useState('');
  const [markSubmitted, setMarkSubmitted] = useState(false);
  const [shareCommunity, setShareCommunity] = useState(false);
  const [screenshots, setScreenshots] = useState<DraftScreenshot[]>([]);
  const [allowBlurredPublicPreview, setAllowBlurredPublicPreview] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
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

  const voice = useVoiceInput({
    languageCode,
    currentText: descField.original,
    onCommitText: (nextText) => {
      setDescField((prev) => ({ ...prev, original: nextText, confirmed: false }));
    },
    onVoiceCommit: ({ langCode }) => {
      setDescField((prev) => ({ ...prev, voiceLang: langCode, confirmed: false }));
    },
  });

  const notesVoice = useVoiceInput({
    languageCode,
    currentText: notesField.original,
    onCommitText: (nextText) => {
      setNotesField((prev) => ({ ...prev, original: nextText, confirmed: false }));
    },
    onVoiceCommit: ({ langCode }) => {
      setNotesField((prev) => ({ ...prev, voiceLang: langCode, confirmed: false }));
    },
  });

  const descNeedsTranslation = fieldRequiresTranslation(descField, languageCode);
  const notesNeedsTranslation = fieldRequiresTranslation(notesField, languageCode);
  const anyTranslationRequired = descNeedsTranslation || notesNeedsTranslation;
  const dispatchBlockedByTranslation =
    (descNeedsTranslation && !descField.confirmed) ||
    (notesNeedsTranslation && !notesField.confirmed);

  const detectedLanguageCode =
    descField.voiceLang && descField.voiceLang !== 'en'
      ? descField.voiceLang
      : detectScriptLanguageCode(descField.original, languageCode);

  const effectiveEnglishDescription = getEffectiveFieldEnglish(descField, languageCode);
  const effectiveEnglishNotes = getEffectiveFieldEnglish(notesField, languageCode);

  useEffect(() => {
    if (prefill) {
      if (prefill.description) {
        setDescField({
          ...createEmptyTranslatableField(),
          original: prefill.description,
        });
      }
      if (prefill.category) setCategory(prefill.category);
      if (prefill.contactMethod) setContactMethod(prefill.contactMethod);
      if (typeof prefill.moneyLost === 'boolean') {
        setMoneyLost(prefill.moneyLost);
        if (prefill.moneyLost) {
          setLossRange((prev) => (prev === 'No loss (₹0)' ? LOSS_RANGES[1] : prev));
        }
      }
      if (prefill.whenHappened) setWhenHappened(prefill.whenHappened);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const severityResult = evaluateSeverity({
    moneyLost,
    whenHappened,
    sharedCredentials,
    vulnerableAffected,
  });

  const route = selectAuthorityRoute({
    category,
    moneyLost,
    contactMethod,
    description,
  });

  const handleAnalyzeAndDraft = async () => {
    if (!description.trim()) {
      showToast('Please describe briefly what happened in your own words.');
      return;
    }
    if (dispatchBlockedByTranslation) {
      showToast(t('home.translateBlockMsg'));
      return;
    }
    if (location.mode === 'manual' && (!location.area.trim() || !location.city.trim())) {
      showToast('Please enter your area/locality and city before continuing.');
      return;
    }
    if (location.pincode && !/^\d{6}$/.test(location.pincode)) {
      showToast('Please enter a valid 6-digit pincode or leave it blank.');
      return;
    }

    const baseText = effectiveEnglishDescription;
    const { hasSecret, scrubbed } = detectAndScrubSecrets(baseText);
    if (hasSecret) {
      if (descNeedsTranslation) {
        setDescField((prev) => ({ ...prev, translated: scrubbed }));
      } else {
        setDescField((prev) => ({ ...prev, original: scrubbed }));
      }
      showToast('We removed OTP/PIN/card digits automatically for your safety.');
    }

    const resolvedBank = moneyLost ? resolveAffectedBank(selectedBank, customBank) : undefined;
    // EMERGENCY BYPASS: CRITICAL money-lost cases open static 1930 panel FIRST
    if (severityResult.severity === 'CRITICAL') {
      onOpenEmergency(resolvedBank);
    }

    setAnalyzing(true);
    const classified = await classifyIncident(scrubbed, contactMethod);
    setAnalyzing(false);
    if (classified.category && CATEGORIES.includes(classified.category)) {
      setCategory(classified.category);
    }
    setDraftTitle(classified.suggestedTitle || `${category} — ${contactMethod}`);
    setStep('review');
  };

  const resolvedArea = location.area.trim() || coarseArea;
  const resolvedCity = location.city.trim() || undefined;
  const resolvedPincode = location.pincode.trim() || pincode;
  const displayRegion =
    resolvedCity && !resolvedArea.toLowerCase().includes(resolvedCity.toLowerCase())
      ? `${resolvedArea}, ${resolvedCity}`
      : resolvedArea;

  const resolvedBank = moneyLost ? resolveAffectedBank(selectedBank, customBank) : undefined;
  const generatedDraft = `TO: ${route.primaryAuthority}
PORTAL: ${route.portalUrl}
DATE: ${new Date().toISOString().slice(0, 10)}
REGION (COARSE AREA ONLY): ${displayRegion} (${resolvedPincode})
CATEGORY: ${category}
CONTACT METHOD: ${contactMethod}
WHEN IT HAPPENED: ${whenHappened}
FINANCIAL LOSS: ${moneyLost ? lossRange : 'No loss (₹0)'}${resolvedBank ? `\n${t('bank.draftLabel')}: ${resolvedBank}` : ''}
CREDENTIALS / REMOTE APP EXPOSED: ${sharedCredentials ? 'Yes' : 'No'}
SENIOR / VULNERABLE AFFECTED: ${vulnerableAffected ? 'Yes' : 'No'}

FACTUAL SUMMARY (Prepared with JagrikONE, reviewed by citizen):
${effectiveEnglishDescription}${effectiveEnglishNotes ? `\n\nADDITIONAL NOTES:\n${effectiveEnglishNotes}` : ''}

NOTE: This draft was reviewed by the citizen before submission. No automatic submission was performed.`;

  const handleSaveCase = () => {
    if (dispatchBlockedByTranslation) {
      setStep('intake');
      showToast(t('home.translateBlockMsg'));
      return;
    }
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
    const hasAck = Boolean(ackNumber.trim());
    const status = hasAck
      ? 'Acknowledgement recorded'
      : markSubmitted
      ? 'Submitted'
      : 'Awaiting citizen action';

    const newCase: CyberCase = {
      id: caseId,
      title: draftTitle || `${category} — ${contactMethod}`,
      category,
      contactMethod,
      summary: effectiveEnglishNotes
        ? `${effectiveEnglishDescription} (Notes: ${effectiveEnglishNotes})`
        : effectiveEnglishDescription,
      originalDescription: anyTranslationRequired
        ? [description.trim(), notesField.original.trim()].filter(Boolean).join('\n\nNotes: ')
        : undefined,
      originalLanguage: anyTranslationRequired ? detectedLanguageCode : undefined,
      translationConfirmed: anyTranslationRequired ? true : undefined,
      coarseArea: resolvedArea,
      city: resolvedCity,
      pincode: resolvedPincode,
      lat: coarseCoords.lat,
      lng: coarseCoords.lng,
      severity: severityResult.severity,
      severityReason: severityResult.reason,
      status,
      moneyLost,
      lossRange: moneyLost ? lossRange : 'No loss (₹0)',
      affectedBank: resolvedBank,
      whenHappened,
      sharedCredentials,
      vulnerableAffected,
      recommendedRouteId: route.id,
      acknowledgementNumber: ackNumber.trim() || undefined,
      filedAt: now,
      shareToCommunity: shareCommunity,
      events: [
        {
          id: `ev-${Date.now()}-1`,
          caseId,
          dayLabel: 'Day 0',
          title: 'Draft prepared & reviewed by citizen',
          detail: `Severity: ${severityResult.severity}. Matched authority: ${route.primaryAuthority}.`,
          timestamp: 'Just now',
          type: 'status',
        },
        ...(hasAck
          ? [
              {
                id: `ev-${Date.now()}-2`,
                caseId,
                dayLabel: 'Day 0',
                title: 'Official acknowledgement recorded',
                detail: `Reference number: ${ackNumber.trim()}`,
                timestamp: 'Just now',
                type: 'status' as const,
              },
            ]
          : []),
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
        { stageNumber: 1, status: markSubmitted || hasAck ? 'completed' : 'active' },
        { stageNumber: 2, status: markSubmitted || hasAck ? 'active' : 'upcoming' },
        { stageNumber: 3, status: 'upcoming' },
        {
          stageNumber: 4,
          status: 'upcoming',
          publicAccountabilityChoice: 'pending',
          publicAccountabilityDraft: `Factual public log: A redacted ${category} report (${
            ackNumber.trim() || 'ref pending'
          }) awaits formal status update after 14 days. Personal details are removed and no individuals are named.`,
        },
        { stageNumber: 5, status: 'upcoming' },
        { stageNumber: 6, status: 'upcoming' },
      ],
      draftText: generatedDraft,
    };

    const startMs = Date.now();
    const extractedId = extractIdentifierCandidate(effectiveEnglishDescription);
    const shortAuth = resolveShortAuthorityLabel({
      category,
      moneyLost,
      contactMethod,
      description: effectiveEnglishDescription,
    });
    const communityReport: CommunityReport | undefined = shareCommunity
      ? {
          id: `rep-${startMs}`,
          scamType: category,
          contactMethod,
          whatWasAsked: redactPiiForCommunity(effectiveEnglishDescription.slice(0, 140)).redacted,
          redactedSummary: redactPiiForCommunity(effectiveEnglishDescription).redacted,
          lossRange: moneyLost ? lossRange : 'No loss',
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
          routedAuthority: route.primaryAuthority,
          reportedIdentifier: extractedId,
          numberOrHandle: extractedId,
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
          verification: 'Accumulating 24h bundle',
          createdAt: now.slice(0, 10),
        }
      : undefined;

    onCreateCase(newCase, communityReport);
  };

  const severityBadgeClass =
    severityResult.severity === 'CRITICAL'
      ? 'bg-danger text-on-danger'
      : severityResult.severity === 'HIGH'
      ? 'bg-warn text-on-primary'
      : severityResult.severity === 'MEDIUM'
      ? 'bg-primary text-on-primary'
      : 'bg-safe text-on-safe';

  const mobileStepLabels = [
    'What happened',
    'Money & urgency',
    'Location & evidence',
    'Review & dispatch',
  ] as const;

  const handleMobileNext = () => {
    if (mobileStep === 1) {
      if (!description.trim()) {
        showToast('Please describe briefly what happened in your own words.');
        return;
      }
      if (dispatchBlockedByTranslation) {
        showToast(t('home.translateBlockMsg'));
        return;
      }
      setMobileStep(2);
      return;
    }
    if (mobileStep === 2) {
      setMobileStep(3);
      return;
    }
    if (mobileStep === 3) {
      if (location.mode === 'manual' && (!location.area.trim() || !location.city.trim())) {
        showToast('Please enter your area/locality and city before continuing.');
        return;
      }
      if (location.pincode && !/^\d{6}$/.test(location.pincode)) {
        showToast('Please enter a valid 6-digit pincode or leave it blank.');
        return;
      }
      setMobileStep(4);
    }
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="px-3.5 py-2.5 sm:p-6 md:p-8 lg:p-10 flex flex-col md:flex-row md:items-end justify-between gap-1 sm:gap-gutter-md">
        <div className="flex flex-col gap-0.5 sm:gap-gutter-xs max-w-2xl">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('report.eyebrow')}
          </span>
          <h1 className="font-headline text-[19px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface">
            {t('report.title')}
          </h1>
          <p className="hidden sm:block font-body text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
            {t('report.sub')}
          </p>
        </div>
        <span className="hidden sm:inline font-mono text-[10px] md:text-[11.5px] text-dark-muted shrink-0">
          Routing table last verified: {AUTHORITY_ROUTES_META.lastVerified}
        </span>
      </section>

      {step === 'intake' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline">
          {/* Intake Wizard */}
          <section className="lg:col-span-8 p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl bg-dark-card flex flex-col gap-2.5 sm:gap-gutter-lg">
            {/* Mobile-only 4-step progress indicator */}
            <div className="md:hidden flex flex-col gap-1.5 pb-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] tracking-[0.05em] text-primary uppercase">
                  Step {mobileStep} of 4 · {mobileStepLabels[mobileStep - 1]}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-sm font-mono text-[10px] ${severityBadgeClass}`}
                >
                  {severityResult.severity}
                </span>
              </div>
              <div className="w-full h-[2px] bg-dark-outline overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 ease-out"
                  style={{ width: `${(mobileStep / 4) * 100}%` }}
                />
              </div>
            </div>

            {/* Step 1: What happened */}
            <div
              className={
                mobileStep === 1
                  ? 'flex flex-col gap-3 md:gap-gutter-lg'
                  : 'hidden md:flex md:flex-col md:gap-gutter-lg'
              }
            >
              <TranslatableField
                id="rep-desc"
                label={t('report.q1')}
                placeholder="e.g. Someone called pretending to be my bank's KYC team and sent an SMS link..."
              rows={3}
              multiline
              state={descField}
              activeLangCode={languageCode}
              onChange={setDescField}
              voice={voice}
              onConfirmedToast={() =>
                showToast('English translation confirmed for authority dispatch.')
              }
            />

              <TranslatableField
                id="rep-notes"
                label={t('report.q1Notes')}
                placeholder={t('report.q1NotesPlaceholder')}
                multiline={false}
                state={notesField}
                activeLangCode={languageCode}
                onChange={setNotesField}
                voice={notesVoice}
                onConfirmedToast={() =>
                  showToast('English translation confirmed for authority dispatch.')
                }
              />

              <div className="hidden md:flex md:flex-col md:gap-gutter-lg">
                <EvidenceUploader
                  items={screenshots}
                  onAddItems={(newItems) => setScreenshots((prev) => [...prev, ...newItems].slice(0, 5))}
                  onRemoveItem={(id) => setScreenshots((prev) => prev.filter((s) => s.id !== id))}
                  onToggleBlurItem={(id) =>
                    setScreenshots((prev) =>
                      prev.map((s) => (s.id === id ? { ...s, blurSensitive: !s.blurSensitive } : s))
                    )
                  }
                  onError={showToast}
                  title="Screenshot Evidence (optional — attached to private case)"
                />

                <IncidentLocationPicker
                  idPrefix="report-loc"
                  value={location}
                  onChange={setLocation}
                />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-2 gap-2.5 sm:gap-gutter-md">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rep-cat" className="font-label text-label-md text-dark-on-card">
                    2. Category hint
                  </label>
                  <select
                    id="rep-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ScamCategory)}
                    className="min-h-11 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-base md:text-body-md focus:border-primary focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rep-method" className="font-label text-label-md text-dark-on-card">
                    3. Contact method
                  </label>
                  <select
                    id="rep-method"
                    value={contactMethod}
                    onChange={(e) => setContactMethod(e.target.value as ContactMethod)}
                    className="min-h-11 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-base md:text-body-md focus:border-primary focus:outline-none"
                  >
                    {CONTACT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Step 2: Money & Urgency */}
            <div
              className={
                mobileStep === 2
                  ? 'flex flex-col gap-3 md:gap-gutter-lg'
                  : 'hidden md:flex md:flex-col md:gap-gutter-lg'
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-gutter-md">
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-dark-on-card">
                    4. Was money lost?
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMoneyLost(false);
                        setLossRange('No loss (₹0)');
                        setSelectedBank('');
                        setCustomBank('');
                      }}
                      className={`min-h-11 rounded-sm border font-label text-label-md transition-colors ${
                        !moneyLost
                          ? 'bg-safe text-on-safe border-safe'
                          : 'bg-dark-surface border-dark-outline text-dark-on-surface'
                      }`}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoneyLost(true);
                        if (lossRange === 'No loss (₹0)') setLossRange(LOSS_RANGES[1]);
                      }}
                      className={`min-h-11 rounded-sm border font-label text-label-md transition-colors ${
                        moneyLost
                          ? 'bg-danger text-on-danger border-danger'
                          : 'bg-dark-surface border-dark-outline text-dark-on-surface'
                      }`}
                    >
                      Yes
                    </button>
                  </div>
                  {moneyLost && (
                    <>
                      <select
                        aria-label="Approximate loss range"
                        value={lossRange}
                        onChange={(e) => setLossRange(e.target.value)}
                        className="min-h-11 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-danger font-body text-base md:text-body-md"
                      >
                        {LOSS_RANGES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <BankSelectorField
                        idPrefix="report-view"
                        selectedBank={selectedBank}
                        customBank={customBank}
                        onSelectBank={setSelectedBank}
                        onCustomBankChange={setCustomBank}
                      />
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <label htmlFor="rep-when" className="font-label text-label-md text-dark-on-card">
                    5. When did it happen?
                  </label>
                  <select
                    id="rep-when"
                    value={whenHappened}
                    onChange={(e) => setWhenHappened(e.target.value)}
                    className="min-h-11 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-base md:text-body-md focus:border-primary focus:outline-none"
                  >
                    {TIME_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-gutter-md">
                <button
                  type="button"
                  onClick={() => setSharedCredentials((v) => !v)}
                  className={`p-3.5 sm:p-gutter-md min-h-11 rounded-sm border text-left flex items-start gap-3 transition-colors ${
                    sharedCredentials
                      ? 'bg-warn-surface border-warn text-on-warn-surface'
                      : 'bg-dark-surface border-dark-outline text-dark-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    {sharedCredentials ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="font-label text-label-md">
                    6. Shared OTP, PIN, password, or installed a remote-access app?
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setVulnerableAffected((v) => !v)}
                  className={`p-3.5 sm:p-gutter-md min-h-11 rounded-sm border text-left flex items-start gap-3 transition-colors ${
                    vulnerableAffected
                      ? 'bg-warn-surface border-warn text-on-warn-surface'
                      : 'bg-dark-surface border-dark-outline text-dark-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    {vulnerableAffected ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="font-label text-label-md">
                    7. Is an elderly or vulnerable person affected?
                  </span>
                </button>
              </div>

              {/* Mobile-only inline severity feedback */}
              <div className="md:hidden p-3.5 rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-dark-muted uppercase">
                    Live Urgency Score
                  </span>
                  <span className={`px-2 py-0.5 rounded-sm font-mono text-[11px] ${severityBadgeClass}`}>
                    {severityResult.severity}
                  </span>
                </div>
                <p className="font-body text-[13px] text-dark-on-surface">
                  {severityResult.reason}
                </p>
              </div>
            </div>

            {/* Step 3: Location & Evidence (mobile only wrapper; desktop keeps order) */}
            <div className="md:hidden">
              {mobileStep === 3 && (
                <div className="flex flex-col gap-3">
                  <EvidenceUploader
                    items={screenshots}
                    onAddItems={(newItems) => setScreenshots((prev) => [...prev, ...newItems].slice(0, 5))}
                    onRemoveItem={(id) => setScreenshots((prev) => prev.filter((s) => s.id !== id))}
                    onToggleBlurItem={(id) =>
                      setScreenshots((prev) =>
                        prev.map((s) => (s.id === id ? { ...s, blurSensitive: !s.blurSensitive } : s))
                      )
                    }
                    onError={showToast}
                    title="Screenshot Evidence (optional — attached to private case)"
                  />

                  <IncidentLocationPicker
                    idPrefix="report-loc-m"
                    value={location}
                    onChange={setLocation}
                  />
                </div>
              )}
            </div>

            {/* Step 4: Review & Dispatch summary (mobile only) + primary CTA */}
            <div
              className={
                mobileStep === 4
                  ? 'flex flex-col gap-4'
                  : 'hidden md:flex md:flex-col md:gap-2'
              }
            >
              <div className="md:hidden p-4 rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-primary uppercase">
                    Ready to draft
                  </span>
                  <span className={`px-2 py-0.5 rounded-sm font-mono text-[11px] ${severityBadgeClass}`}>
                    {severityResult.severity}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                  <div>
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Category</dt>
                    <dd className="text-dark-on-surface truncate">{category}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Method</dt>
                    <dd className="text-dark-on-surface truncate">{contactMethod}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Money lost</dt>
                    <dd className="text-dark-on-surface">{moneyLost ? lossRange : 'No loss'}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Screenshots</dt>
                    <dd className="text-dark-on-surface">{screenshots.length} attached</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Matched authority</dt>
                    <dd className="text-dark-on-surface">{route.primaryAuthority}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="font-mono text-[10px] text-dark-muted uppercase">Area</dt>
                    <dd className="text-dark-on-surface">
                      {displayRegion} ({resolvedPincode})
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleAnalyzeAndDraft}
                  disabled={analyzing || dispatchBlockedByTranslation}
                  className="w-full min-h-12 px-6 py-3 rounded-sm bg-primary text-on-primary font-label text-label-lg hover:bg-lime-soft disabled:opacity-45 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                >
                  <span>
                    {analyzing
                      ? 'Classifying & preparing draft...'
                      : severityResult.severity === 'CRITICAL'
                      ? t('report.evalCriticalBtn')
                      : t('report.evalBtn')}
                  </span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {dispatchBlockedByTranslation ? 'lock' : 'arrow_forward'}
                  </span>
                </button>
                {dispatchBlockedByTranslation && (
                  <p className="inline-flex items-start gap-1.5 font-label text-label-sm text-primary">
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

            {/* Mobile-only Back / Next step navigation */}
            <div className="md:hidden flex items-center gap-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              {mobileStep > 1 && (
                <button
                  type="button"
                  onClick={() => setMobileStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : prev))}
                  className="min-h-11 px-4 rounded-sm bg-dark-surface border border-dark-outline text-dark-on-surface font-label text-label-md flex items-center justify-center gap-1"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    arrow_back
                  </span>
                  <span>Back</span>
                </button>
              )}
              {mobileStep < 4 && (
                <button
                  type="button"
                  onClick={handleMobileNext}
                  className="flex-1 min-h-11 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-1.5"
                >
                  <span>Next</span>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    arrow_forward
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* Live Severity Preview & Will / Will Not Guardrail */}
          <aside className="hidden lg:flex lg:col-span-4 p-gutter-lg lg:p-gutter-xl bg-dark-surface flex-col gap-gutter-md">
            <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-dark-muted uppercase">
                  Live Severity Engine
                </span>
                <span className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm ${severityBadgeClass}`}>
                  {severityResult.severity}
                </span>
              </div>
              <p className="font-body text-body-md text-dark-on-card">
                {severityResult.reason}
              </p>
            </div>

            <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2">
              <span className="font-mono text-mono-sm text-primary uppercase">
                Matched Authority Route
              </span>
              <h2 className="font-title text-title-md text-dark-on-card">
                {route.primaryAuthority}
              </h2>
              {route.secondaryAuthority && (
                <span className="font-label text-label-sm text-dark-muted">
                  Also: {route.secondaryAuthority}
                </span>
              )}
              <p className="font-body text-body-md text-dark-muted">{route.guidance}</p>
            </div>

            <div className="p-gutter-md rounded-sm bg-dark-elevated border border-dark-outline flex flex-col gap-2">
              <span className="font-mono text-mono-sm text-primary uppercase">
                JagrikONE Will / Will Not
              </span>
              <ul className="flex flex-col gap-1.5 font-label text-label-sm text-dark-on-elevated">
                <li className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-safe text-title-md shrink-0" aria-hidden="true">check</span>
                  <span>Will draft a clear complaint and link the right official portal.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-danger text-title-md shrink-0" aria-hidden="true">close</span>
                  <span>Will NOT submit anything without your review and approval.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-danger text-title-md shrink-0" aria-hidden="true">close</span>
                  <span>Will NOT decide guilt or guarantee investigation outcomes.</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      ) : (
        /* Review, Citizen Approval Gate & Save Case Step */
        <div className="p-4 sm:p-gutter-lg lg:p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-gutter-lg bg-dark-card">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm ${severityBadgeClass}`}>
                  {severityResult.severity}
                </span>
                <h2 className="font-headline text-headline-md text-dark-on-card">
                  Citizen Approval Gate
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStep('intake')}
                className="font-label text-label-sm text-primary hover:underline"
              >
                ← Edit details
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="draft-title" className="font-label text-label-sm text-dark-muted">
                Case Title
              </label>
              <input
                id="draft-title"
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="min-h-11 px-4 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-title text-title-md focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-sm text-primary uppercase">
                  Prepared Complaint Draft
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedDraft).catch(() => {});
                    showToast('Complaint draft copied to clipboard.');
                  }}
                  className="font-mono text-mono-sm text-dark-on-card hover:text-primary"
                >
                  Copy text
                </button>
              </div>
              <pre className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline font-mono text-mono-sm text-dark-on-surface whitespace-pre-wrap leading-relaxed">
                {generatedDraft}
              </pre>
            </div>

            <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2">
              <span className="font-mono text-mono-sm text-primary uppercase">
                Evidence Checklist (save privately in My Cases)
              </span>
              <ul className="list-disc list-inside font-body text-body-md text-dark-muted">
                <li>Screenshots of SMS, WhatsApp messages, or lookalike link</li>
                <li>Call log timestamp showing duration and caller number</li>
                <li>Payment receipt / UTR / transaction ID (if money was lost)</li>
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-gutter-md">
            <div className="p-gutter-lg rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-gutter-sm">
              <span className="font-mono text-mono-sm text-primary uppercase">
                Step A · Submit Yourself
              </span>
              <h3 className="font-title text-title-lg text-dark-on-surface">
                {route.primaryAuthority}
              </h3>
              <p className="font-body text-body-md text-dark-muted">{route.guidance}</p>
              <a
                href={route.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group min-h-11 px-4 py-2.5 rounded-sm bg-dark-elevated border border-primary/50 text-primary font-label text-label-md flex items-center justify-between hover:bg-primary hover:text-on-primary transition-colors"
              >
                <span>{route.portalLabel}</span>
                <span className="material-symbols-outlined cta-arrow" aria-hidden="true">
                  open_in_new
                </span>
              </a>
              <span className="font-label text-label-sm text-dark-muted">
                External official portal · Last checked {route.lastVerified}
              </span>
            </div>

            <div className="p-gutter-lg rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-gutter-sm">
              <span className="font-mono text-mono-sm text-primary uppercase">
                Step B · Track in My Cases
              </span>

              <button
                type="button"
                onClick={() => setMarkSubmitted((v) => !v)}
                className="p-gutter-sm rounded-sm bg-dark-card border border-dark-outline flex items-center gap-2.5 text-left"
              >
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  {markSubmitted ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span className="font-label text-label-md text-dark-on-card">
                  I have submitted this report on the official portal
                </span>
              </button>

              <div className="flex flex-col gap-1">
                <label htmlFor="ack-num" className="font-label text-label-sm text-dark-muted">
                  Official Acknowledgement Number (optional, +10 bonus points)
                </label>
                <input
                  id="ack-num"
                  type="text"
                  value={ackNumber}
                  onChange={(e) => setAckNumber(e.target.value)}
                  placeholder="e.g. NCRP-2026-XXXXXX"
                  className="min-h-11 px-3 rounded-sm bg-dark-card text-dark-on-card border border-dark-outline font-mono text-mono-sm focus:border-primary focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setShareCommunity((v) => !v)}
                className="p-gutter-sm rounded-sm bg-dark-card border border-dark-outline flex items-start gap-2.5 text-left"
              >
                <span className="material-symbols-outlined text-safe shrink-0" aria-hidden="true">
                  {shareCommunity ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span className="font-label text-label-sm text-dark-muted">
                  Optional opt-in: Share a <strong className="text-dark-on-card">redacted, area-level version</strong> ({coarseArea}, no personal data) immediately into a 24-hour accumulation bundle in All Reports &amp; Nearby Scams.
                </span>
              </button>

              {shareCommunity && screenshots.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllowBlurredPublicPreview((v) => !v)}
                  className="p-gutter-sm rounded-sm bg-dark-card border border-dark-outline flex items-start gap-2.5 text-left"
                >
                  <span className="material-symbols-outlined text-primary shrink-0" aria-hidden="true">
                    {allowBlurredPublicPreview ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="font-label text-label-sm text-dark-muted">
                    Allow blurred screenshot preview in public All Reports (off by default — others only see an evidence count badge).
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveCase}
                className="w-full min-h-12 px-6 py-3 rounded-sm bg-primary text-on-primary font-label text-label-lg hover:bg-lime-soft transition-colors flex items-center justify-center gap-2"
              >
                <span>{t('report.saveToCases')}</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  folder_open
                </span>
              </button>
            </div>

            <p className="font-label text-label-sm text-dark-muted">
              {AUTHORITY_ROUTES_META.maintenanceNote}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
