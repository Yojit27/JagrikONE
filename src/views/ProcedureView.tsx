import React, { useState } from 'react';
import type { NavTab } from '../lib/supabaseSchema';
import { SlidingPillTabs } from '../components/SlidingPillTabs';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from '../components/AutoTranslate';

interface ProcedureViewProps {
  onSelectTab: (tab: NavTab) => void;
}

const JOURNEY_STEPS = [
  ['01', 'Describe', 'Paste text, link, QR code, screenshot, or speak in plain words.'],
  ['02', 'Analyse', 'Review calm red-flag reasons and community pattern matches.'],
  ['03', 'Ask', 'Confirm 6 quick context facts (money lost, OTP/remote app, timing).'],
  ['04', 'Score', 'Deterministic severity engine assigns Critical / High / Medium / Low with reason.'],
  ['05', 'Route', 'Matches official route: 1930 + NCRP, Chakshu, TRAI, RBI, SEBI, or Sanchar Saathi.'],
  ['06', 'Report', 'Citizen reviews every line before submitting on the official portal.'],
  ['07', 'Track', 'Record acknowledgement number & follow the 6-stage escalation ladder.'],
  ['08', 'Protect', 'Share redacted warnings, take quick quizzes, and strengthen Family Circle.'],
];

interface LadderStageDetail {
  num: number;
  code: string;
  shortLabel: string;
  title: string;
  timingShort: string;
  timingPill: string;
  heightClass: string;
  ownershipLabel: string;
  isOptional: boolean;
  whoDecides: string;
  whatHappens: React.ReactNode;
  whatCitizenSees: React.ReactNode;
  whyItExists: string;
  fourthLabel: string;
  fourthTone: 'limit' | 'safeguard';
  fourthBody: React.ReactNode;
  ctaLabel: string;
  ctaTab: NavTab;
}

const LADDER_STAGES: LadderStageDetail[] = [
  {
    num: 1,
    code: '01',
    shortLabel: 'Initial report',
    title: 'Initial report to the authority',
    timingShort: 'Within 24 hrs',
    timingPill: 'Within 24 hrs',
    heightClass: 'md:h-20',
    ownershipLabel: 'PLATFORM-PREPARED',
    isOptional: false,
    whoDecides: 'Citizen submits',
    whatHappens: (
      <>
        Your description, screenshot evidence, and severity level are structured into a clear
        complaint. JagrikONE recommends the right channel (1930/NCRP for money lost, Chakshu for
        suspicious calls/SMS/WhatsApp, bank &amp; RBI Ombudsman for disputes, TRAI for spam, SEBI
        for investment fraud, Sanchar Saathi for SIM/phone misuse). Reports enter a{' '}
        <strong className="text-dark-on-surface">24-hour accumulation window</strong> so matching
        reports are bundled before routing to the directed authority, and the official
        acknowledgement number is saved.
      </>
    ),
    whatCitizenSees: (
      <>
        A case card with recommended route, ready-to-use summary, screenshot evidence checklist,
        24h accumulation timer, and neutral status (
        <span className="font-mono text-mono-sm text-primary">Awaiting citizen action</span> →{' '}
        <span className="font-mono text-mono-sm text-primary">Submitted</span> →{' '}
        <span className="font-mono text-mono-sm text-primary">Acknowledgement recorded</span>).
      </>
    ),
    whyItExists:
      'Every later stage depends on a documented start. This creates the case record, clock, and evidence bundle.',
    fourthLabel: 'Safeguard / Emergency bypass',
    fourthTone: 'limit',
    fourthBody: (
      <>
        If money was already lost (<span className="font-mono text-danger">CRITICAL</span>),{' '}
        <strong className="text-on-danger-surface">1930</strong> and NCRP appear{' '}
        <strong className="text-on-danger-surface">immediately</strong> — the citizen never waits
        for the 24-hour window.
      </>
    ),
    ctaLabel: 'Try New Report',
    ctaTab: 'report',
  },
  {
    num: 2,
    code: '02',
    shortLabel: 'Gentle reminder',
    title: 'Automated gentle reminder',
    timingShort: '3–4 days',
    timingPill: '3–4 days, no response',
    heightClass: 'md:h-28',
    ownershipLabel: 'PLATFORM-PREPARED',
    isOptional: false,
    whoDecides: 'Citizen sends',
    whatHappens:
      'If no acknowledgement or response is recorded, JagrikONE prompts the citizen to check complaint status using the acknowledgement number and prepares a short, polite follow-up message to send to the authority or bank. No escalation yet.',
    whatCitizenSees: (
      <>
        Notification, one-tap link to the portal status page, editable follow-up message draft, and
        a <span className="font-mono text-mono-sm text-primary">&lsquo;Reminder&rsquo;</span> entry
        on the case timeline.
      </>
    ),
    whyItExists:
      'Many complaints stall from a missed queue rather than refusal. A low-friction nudge gives the authority a fair chance to respond.',
    fourthLabel: 'Safeguard',
    fourthTone: 'safeguard',
    fourthBody: (
      <>
        Fires <strong className="text-on-safe-surface">only</strong> if no response has been
        recorded. Logging a reply automatically pauses the ladder.
      </>
    ),
    ctaLabel: 'View My Cases',
    ctaTab: 'cases',
  },
  {
    num: 3,
    code: '03',
    shortLabel: 'Senior escalation',
    title: 'Escalation to a senior officer',
    timingShort: '1 week',
    timingPill: '1 week, no response',
    heightClass: 'md:h-36',
    ownershipLabel: 'PLATFORM-PREPARED',
    isOptional: false,
    whoDecides: 'Citizen approves',
    whatHappens:
      'Guides the citizen to the next supervisory level or grievance mechanism (e.g., supervisory police or cybercrime nodal officer for NCRP, bank nodal officer and RBI grievance route for payment disputes), bundling the original complaint, reminder, and full timeline together.',
    whatCitizenSees: (
      <>
        The next step (type of officer or body), a prepared escalation letter with full history, and
        status{' '}
        <span className="font-mono text-mono-sm text-primary">
          &lsquo;Escalation available&rsquo;
        </span>
        .
      </>
    ),
    whyItExists:
      'Moves a stalled complaint from the front desk to someone who can direct action without forcing the citizen to re-explain everything.',
    fourthLabel: 'Safeguard / Dependency',
    fourthTone: 'safeguard',
    fourthBody:
      'Requires a verified regional grievance directory. Until verified for an area, JagrikONE links to the official grievance page instead of guessing a name.',
    ctaLabel: 'View My Cases',
    ctaTab: 'cases',
  },
  {
    num: 4,
    code: '04',
    shortLabel: 'Public log',
    title: 'Public accountability',
    timingShort: '2 weeks',
    timingPill: '2 weeks, unresolved',
    heightClass: 'md:h-44',
    ownershipLabel: 'PLATFORM-PREPARED',
    isOptional: false,
    whoDecides: 'Citizen consents',
    whatHappens:
      'Offers a redacted, educational public awareness post built from the case timeline (scam type, how long pending, and which route was followed) with all sensitive details stripped.',
    whatCitizenSees: (
      <>
        An exact preview of the post with every redaction shown, and clear{' '}
        <strong className="text-dark-on-surface">Approve / Edit / Decline</strong> buttons.
      </>
    ),
    whyItExists:
      'Constructive visibility motivates action and warns neighbours about active scams. It is the first stage beyond private channels.',
    fourthLabel: 'Safeguards',
    fourthTone: 'safeguard',
    fourthBody:
      'Factual statements only; no unsupported accusations; no personal names, phone numbers, account details, or exact locations; names institutions rather than individuals; requires explicit citizen consent; updated or removed once resolved.',
    ctaLabel: 'View My Cases',
    ctaTab: 'cases',
  },
  {
    num: 5,
    code: '05',
    shortLabel: 'RTI draft',
    title: 'RTI draft (your choice)',
    timingShort: '3 weeks',
    timingPill: '3 weeks, unresolved',
    heightClass: 'md:h-52',
    ownershipLabel: 'OPTIONAL · CITIZEN-CONTROLLED',
    isOptional: true,
    whoDecides: 'Citizen files or not',
    whatHappens:
      'If the matter involves information held by a public authority, prepares a Right to Information (RTI Act, 2005) draft asking for the date the complaint was received, action taken so far, assigned officer, and reasons for delay.',
    whatCitizenSees:
      'An editable draft with every field visible, a plain-language note explaining what RTI can and cannot do, and the choice to file or skip. JagrikONE never files it for you.',
    whyItExists:
      'Creates a formal, time-bound record. Under the RTI Act, 2005, a Public Information Officer generally must respond within 30 days, with appeal routes if missing or unsatisfactory.',
    fourthLabel: 'Honest limits',
    fourthTone: 'limit',
    fourthBody: (
      <>
        RTI obtains <strong className="text-on-danger-surface">information</strong> — it cannot
        compel an investigation. Some bodies are exempt, and private entities such as most banks
        fall outside RTI.
      </>
    ),
    ctaLabel: 'View My Cases',
    ctaTab: 'cases',
  },
  {
    num: 6,
    code: '06',
    shortLabel: 'Legal aid',
    title: 'Legal aid and pro-bono help',
    timingShort: '1 month',
    timingPill: '1 month, unresolved',
    heightClass: 'md:h-60',
    ownershipLabel: 'OPTIONAL · CITIZEN-CONTROLLED',
    isOptional: true,
    whoDecides: 'Citizen chooses',
    whatHappens:
      'Offers to connect the citizen with appropriate legal assistance — eligible legal-aid services, pro-bono lawyers, law clinics, or NGOs — turning the documented case timeline into the starting evidence file.',
    whatCitizenSees:
      'A clean exportable case file (timeline, acknowledgements, reminders, escalation letters, RTI replies) and a list of assistance options.',
    whyItExists:
      'After a month of documented effort, citizens who want to pursue formal remedies (such as consulting a lawyer about approaching a court or magistrate) have everything organized.',
    fourthLabel: 'Honest limits',
    fourthTone: 'limit',
    fourthBody: (
      <>
        JagrikONE does <strong className="text-on-danger-surface">not</strong> give legal advice
        and does <strong className="text-on-danger-surface">not</strong> guarantee a lawyer or
        outcome. Partner connections depend on verified local legal-aid availability.
      </>
    ),
    ctaLabel: 'View My Cases',
    ctaTab: 'cases',
  },
];

export function ProcedureView({ onSelectTab }: ProcedureViewProps) {
  const { t } = useLanguage();
  const [selectedStageNum, setSelectedStageNum] = useState<number | null>(1);
  const [mobileTab, setMobileTab] = useState<'ladder' | 'journey' | 'pillars'>('ladder');
  const [expandedJourneyNum, setExpandedJourneyNum] = useState<string | null>(null);
  const [openDetailCell, setOpenDetailCell] = useState<'happens' | 'sees' | 'why' | 'guard'>(
    'happens'
  );

  const selectedStage =
    selectedStageNum !== null
      ? LADDER_STAGES.find((s) => s.num === selectedStageNum) ?? LADDER_STAGES[0]
      : null;

  const goPrev = () => {
    if (selectedStageNum === null) {
      setSelectedStageNum(1);
      return;
    }
    setSelectedStageNum((prev) => (prev && prev > 1 ? prev - 1 : 6));
  };

  const goNext = () => {
    if (selectedStageNum === null) {
      setSelectedStageNum(1);
      return;
    }
    setSelectedStageNum((prev) => (prev && prev < 6 ? prev + 1 : 1));
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 flex flex-col gap-1.5 sm:gap-gutter-sm">
        <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
          {t('proc.eyebrow')}
        </span>
        <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface text-balance">
          {t('proc.title')}
        </h1>
        <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted max-w-3xl">
          {t('proc.sub')}
        </p>
      </section>

      {/* Mobile-only 1-row sub-tab bar */}
      <div className="md:hidden sticky top-[52px] sm:top-14 z-20 px-3 py-2 bg-dark-card/95 backdrop-blur border-b border-dark-outline">
        <div
          role="tablist"
          aria-label="Procedure sections"
          className="grid grid-cols-3 gap-1 p-1 rounded-full bg-dark-surface border border-dark-outline"
        >
          {(
            [
              ['ladder', 'Ladder'],
              ['journey', 'Journey'],
              ['pillars', 'Pillars'],
            ] as const
          ).map(([id, label]) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileTab(id)}
                className={`h-8 px-2 rounded-full font-mono text-[11px] font-medium transition-colors truncate ${
                  active
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-dark-muted hover:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3 Core Promises */}
      <section
        className={`${
          mobileTab === 'pillars' ? 'grid' : 'hidden md:grid'
        } grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-dark-outline bg-dark-card`}
      >
        {[
          [t('proc.p1Title'), t('proc.p1Desc')],
          [t('proc.p2Title'), t('proc.p2Desc')],
          [t('proc.p3Title'), t('proc.p3Desc')],
        ].map(([title, desc]) => (
          <div key={title} className="p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl flex flex-col gap-1 sm:gap-2">
            <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">{title}</span>
            <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-on-card">{desc}</p>
          </div>
        ))}
      </section>

      {/* 4 Interconnected Pillars Loop */}
      <section
        className={`${
          mobileTab === 'pillars' ? 'flex' : 'hidden md:flex'
        } px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5`}
      >
        <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-surface">
          {t('proc.pillarsTitle')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-gutter-sm">
          {[
            ['Pillar 1', 'Community Intelligence', 'Coarse area/pincode maps, 24-hour accumulation & dispatch bundles, 5-input confidence.'],
            ['Pillar 2', 'Check & Incident Assistant', 'Scam checker, static link inspection, severity engine, and authority routing.'],
            ['Pillar 3', 'Accountability Ladder', '6 neutral statuses, evidence vault, Stage 4 citizen approval, RTI honest limits.'],
            ['Pillar 4', 'Prevention & Awareness', '9 scam scripts, 7 Golden Rules, quizzes, Senior Mode, and Family Circle.'],
          ].map(([p, title, body]) => (
            <article key={p} className="p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-1.5 sm:gap-2">
              <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">{p}</span>
              <h3 className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] lg:text-title-lg leading-[1.3] font-semibold text-dark-on-card">
                <AutoTranslate text={title} />
              </h3>
              <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
                <AutoTranslate text={body} />
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* 8-Step End-to-End Citizen Journey */}
      <section
        className={`${
          mobileTab === 'journey' ? 'flex' : 'hidden md:flex'
        } px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 bg-dark-card flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5`}
      >
        <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-card">
          {t('proc.journeyTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-1.5 md:gap-gutter-xs">
          {JOURNEY_STEPS.map(([num, label, desc]) => {
            const isOpen = expandedJourneyNum === num;
            return (
              <div
                key={num}
                className="rounded-sm bg-dark-surface border border-dark-outline flex flex-col md:p-5 md:gap-1 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedJourneyNum(isOpen ? null : num)}
                  className="md:hidden w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] text-primary shrink-0">{num}</span>
                    <span className="font-title text-[13px] font-semibold text-dark-on-surface truncate">
                      <AutoTranslate text={label} />
                    </span>
                  </div>
                  <span
                    className={`material-symbols-outlined text-[18px] text-dark-muted shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <div className="hidden md:flex items-center justify-between">
                  <span className="font-title text-title-md text-dark-on-surface">
                    <AutoTranslate text={label} />
                  </span>
                  <span className="font-mono text-mono-sm text-primary">{num}</span>
                </div>
                <p
                  className={`${
                    isOpen ? 'block px-3 pb-2.5 pt-1 border-t border-dark-outline/60' : 'hidden'
                  } md:block md:p-0 md:border-t-0 font-label text-label-sm text-dark-muted`}
                >
                  <AutoTranslate text={desc} />
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive 6-Stage Escalation Ladder */}
      <section
        className={`${
          mobileTab === 'ladder' ? 'flex' : 'hidden md:flex'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl flex-col gap-3 sm:gap-gutter-md min-w-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[16px] md:text-headline-md text-dark-on-surface">
              {t('proc.ladderTitle')}
            </h2>
            <p className="font-mono text-[10.5px] md:text-mono-sm text-dark-muted">
              {t('proc.ladderSub')}
            </p>
          </div>
          <span className="hidden md:inline font-mono text-mono-sm text-dark-muted">
            Guidance milestones · Not statutory deadlines
          </span>
        </div>

        {/* Sliding oval pill stage selector (desktop/tablet; mobile uses compact 3x2 chips below) */}
        <div className="hidden md:block min-w-0">
          <SlidingPillTabs
            ariaLabel="Escalation stage quick selector"
            activeId={selectedStageNum !== null ? String(selectedStageNum) : ''}
            onChange={(id) => setSelectedStageNum(Number(id))}
            items={[
              { id: '1', label: t('proc.stage1') },
              { id: '2', label: t('proc.stage2') },
              { id: '3', label: t('proc.stage3') },
              { id: '4', label: t('proc.stage4') },
              { id: '5', label: t('proc.stage5') },
              { id: '6', label: t('proc.stage6') },
            ]}
          />
        </div>

        {/* Stair-step selector: 3x2 compact grid on mobile, 6 stair-steps on md+ */}
        <div
          role="group"
          aria-label="6-stage escalation ladder selector"
          className="grid grid-cols-3 md:grid-cols-6 gap-1.5 md:gap-gutter-xs md:items-end pt-gutter-xs min-w-0"
        >
          {LADDER_STAGES.map((stage) => {
            const isSelected = selectedStageNum === stage.num;
            return (
              <button
                key={stage.num}
                type="button"
                role="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedStageNum(stage.num)}
                className={`relative min-h-[60px] md:min-h-[84px] ${stage.heightClass} p-2 md:p-gutter-sm rounded-sm border transition-all duration-200 flex flex-col justify-between text-left overflow-hidden focus:outline-none focus-visible:ring-1 focus-visible:ring-primary ${
                  isSelected
                    ? 'border-primary bg-dark-elevated shadow-[0_0_0_1px_rgba(224,255,145,0.22)]'
                    : 'border-dark-outline bg-dark-card hover:border-primary/60 hover:bg-dark-elevated/40'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[2px] bg-primary"
                  />
                )}
                <div className="w-full flex items-center justify-between gap-1">
                  <span
                    className={`font-mono text-mono-sm tabular-nums ${
                      isSelected ? 'text-primary font-semibold' : 'text-primary/85'
                    }`}
                  >
                    {stage.code}
                  </span>
                  {stage.isOptional && (
                    <span className="font-mono text-[9px] uppercase text-dark-muted">
                      opt
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span
                    className={`font-label text-label-sm truncate ${
                      isSelected ? 'text-dark-on-surface font-semibold' : 'text-dark-on-card'
                    }`}
                  >
                    {stage.shortLabel}
                  </span>
                  <span className="font-mono text-[10px] text-dark-muted truncate">
                    {stage.timingShort}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Calm timing disclaimer directly beneath the ladder */}
        <p className="font-label text-label-sm text-dark-muted">
          Timings are JagrikONE platform milestones, not statutory deadlines. Stages adapt by case type, and non-applicable stages are hidden inside My Cases.
        </p>

        {/* Animated Single-Stage Detail Box */}
        {selectedStage ? (
          <div
            key={selectedStage.num}
            className="view-enter rounded-sm bg-dark-card border border-dark-outline overflow-hidden flex flex-col min-w-0"
          >
            {/* Header Bar */}
            <div className="px-4 sm:px-gutter-lg py-4 sm:py-gutter-md bg-dark-surface/70 border-b border-dark-outline flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-2.5 py-1 rounded-sm bg-primary/15 border border-primary/50 font-mono text-mono-sm text-primary tabular-nums uppercase">
                    STAGE {selectedStage.code} OF 06
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-dark-card border border-dark-outline font-mono text-[11px] text-dark-on-card">
                    {selectedStage.timingPill}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-sm font-mono text-[10px] uppercase border ${
                      selectedStage.isOptional
                        ? 'bg-dark-elevated border-warn/50 text-warn'
                        : 'bg-dark-elevated border-dark-outline text-dark-muted'
                    }`}
                  >
                    {selectedStage.ownershipLabel}
                  </span>
                </div>

                {/* Prev / Next Stepper + Clear Button */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={goPrev}
                    className="min-h-10 sm:min-h-8 px-3 sm:px-2.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[11px] text-dark-on-card hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
                  >
                    ← {t('proc.prevStage')}
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    className="min-h-10 sm:min-h-8 px-3 sm:px-2.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[11px] text-dark-on-card hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
                  >
                    {t('proc.nextStage')} →
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStageNum(null)}
                    aria-label="Close stage detail"
                    title="Close detail panel"
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-sm bg-dark-card border border-dark-outline text-dark-muted hover:border-primary hover:text-primary inline-flex items-center justify-center shrink-0"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-headline text-headline-md text-dark-on-surface">
                  {selectedStage.title}
                </h3>
                <span className="font-mono text-mono-sm text-dark-muted tabular-nums">
                  {selectedStage.code}/06
                </span>
              </div>
            </div>

            {/* 2x2 Architectural Breakdown Grid (accordions on < md, all open on md+) */}
            <div className="grid grid-cols-1 md:grid-cols-2">
              {/* Cell 1: What happens */}
              <div className="p-3 md:p-gutter-lg border-b border-dark-outline md:border-r flex flex-col gap-2 min-w-0">
                <button
                  type="button"
                  aria-expanded={openDetailCell === 'happens'}
                  onClick={() => setOpenDetailCell('happens')}
                  className="md:hidden w-full flex items-center justify-between text-left"
                >
                  <span className="font-mono text-[11px] text-primary uppercase">
                    {t('proc.whatHappens')}
                  </span>
                  <span
                    className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform ${
                      openDetailCell === 'happens' ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <span className="hidden md:inline font-mono text-mono-sm text-primary uppercase">
                  {t('proc.whatHappens')}
                </span>
                <p
                  className={`${
                    openDetailCell === 'happens' ? 'block' : 'hidden md:block'
                  } font-body text-[12.5px] md:text-body-md text-dark-on-card leading-relaxed`}
                >
                  {typeof selectedStage.whatHappens === 'string' ? (
                    <AutoTranslate text={selectedStage.whatHappens} />
                  ) : (
                    selectedStage.whatHappens
                  )}
                </p>
              </div>

              {/* Cell 2: What the citizen sees */}
              <div className="p-3 md:p-gutter-lg border-b border-dark-outline flex flex-col gap-2 min-w-0">
                <button
                  type="button"
                  aria-expanded={openDetailCell === 'sees'}
                  onClick={() => setOpenDetailCell('sees')}
                  className="md:hidden w-full flex items-center justify-between text-left"
                >
                  <span className="font-mono text-[11px] text-primary uppercase">
                    {t('proc.whatCitizenSees')}
                  </span>
                  <span
                    className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform ${
                      openDetailCell === 'sees' ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <span className="hidden md:inline font-mono text-mono-sm text-primary uppercase">
                  {t('proc.whatCitizenSees')}
                </span>
                <p
                  className={`${
                    openDetailCell === 'sees' ? 'block' : 'hidden md:block'
                  } font-body text-[12.5px] md:text-body-md text-dark-on-card leading-relaxed`}
                >
                  {typeof selectedStage.whatCitizenSees === 'string' ? (
                    <AutoTranslate text={selectedStage.whatCitizenSees} />
                  ) : (
                    selectedStage.whatCitizenSees
                  )}
                </p>
              </div>

              {/* Cell 3: Why it exists */}
              <div className="p-3 md:p-gutter-lg border-b md:border-b-0 border-dark-outline md:border-r flex flex-col gap-2 min-w-0">
                <button
                  type="button"
                  aria-expanded={openDetailCell === 'why'}
                  onClick={() => setOpenDetailCell('why')}
                  className="md:hidden w-full flex items-center justify-between text-left"
                >
                  <span className="font-mono text-[11px] text-dark-muted uppercase">
                    {t('proc.whyItExists')}
                  </span>
                  <span
                    className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform ${
                      openDetailCell === 'why' ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <span className="hidden md:inline font-mono text-mono-sm text-dark-muted uppercase">
                  {t('proc.whyItExists')}
                </span>
                <p
                  className={`${
                    openDetailCell === 'why' ? 'block' : 'hidden md:block'
                  } font-body text-[12.5px] md:text-body-md text-dark-muted leading-relaxed`}
                >
                  <AutoTranslate text={selectedStage.whyItExists} />
                </p>
              </div>

              {/* Cell 4: Safeguard / Honest limits */}
              <div
                className={`p-3 md:p-gutter-lg flex flex-col gap-2 min-w-0 border-l-2 ${
                  selectedStage.fourthTone === 'limit'
                    ? 'bg-danger-surface/55 border-l-danger'
                    : 'bg-safe-surface/55 border-l-safe'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={openDetailCell === 'guard'}
                  onClick={() => setOpenDetailCell('guard')}
                  className="md:hidden w-full flex items-center justify-between text-left"
                >
                  <span
                    className={`font-mono text-[11px] uppercase ${
                      selectedStage.fourthTone === 'limit' ? 'text-danger' : 'text-safe'
                    }`}
                  >
                    {selectedStage.fourthLabel}
                  </span>
                  <span
                    className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform ${
                      openDetailCell === 'guard' ? 'rotate-180 text-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </button>
                <span
                  className={`hidden md:inline font-mono text-mono-sm uppercase ${
                    selectedStage.fourthTone === 'limit' ? 'text-danger' : 'text-safe'
                  }`}
                >
                  {selectedStage.fourthLabel}
                </span>
                <p
                  className={`${
                    openDetailCell === 'guard' ? 'block' : 'hidden md:block'
                  } font-body text-[12.5px] md:text-body-md leading-relaxed ${
                    selectedStage.fourthTone === 'limit'
                      ? 'text-on-danger-surface'
                      : 'text-on-safe-surface'
                  }`}
                >
                  {selectedStage.fourthBody}
                </p>
              </div>
            </div>

            {/* Bottom Micro-strip: Who decides + Contextual Shortcut */}
            <div className="px-gutter-lg py-gutter-sm bg-dark-surface/60 border-t border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm">
                <span className="text-dark-muted uppercase">Who decides:</span>
                <span className="text-primary">{selectedStage.whoDecides}</span>
              </div>

              <button
                type="button"
                onClick={() => onSelectTab(selectedStage.ctaTab)}
                className="group inline-flex items-center gap-1.5 min-h-9 px-4 rounded-sm bg-dark-elevated border border-primary/50 font-label text-label-sm text-primary hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
              >
                <span>{selectedStage.ctaLabel}</span>
                <span
                  className="material-symbols-outlined text-title-md cta-arrow"
                  aria-hidden="true"
                >
                  north_east
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-gutter-lg rounded-sm bg-dark-card border border-dark-outline flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="font-mono text-mono-sm text-dark-muted">
              Click any stage above to inspect it in detail.
            </span>
            <button
              type="button"
              onClick={() => setSelectedStageNum(1)}
              className="min-h-9 px-3.5 rounded-sm bg-primary text-on-primary font-label text-label-sm hover:bg-lime-soft"
            >
              Inspect Stage 01
            </button>
          </div>
        )}
      </section>

      {/* 5 Design Principles */}
      <section
        className={`${
          mobileTab === 'pillars' ? 'flex' : 'hidden md:flex'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl bg-dark-card flex-col gap-3 sm:gap-gutter-md`}
      >
        <h2 className="font-headline text-headline-md text-dark-on-card">
          Five non-negotiable design principles
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-gutter-xs">
          {[
            ['Citizen in control', 'Nothing submitted, published, or escalated without explicit approval.'],
            ['Explain, do not just decide', 'Plain-language reasons instead of opaque numeric risk scores.'],
            ['Honest uncertainty', 'Mixed signals always lean cautious; we admit when we cannot be sure.'],
            ['Privacy by default', 'Auto-redaction previews, blurred screenshots, coarse areas, 24h accumulation bundles.'],
            ['Independent & transparent', 'Not a government portal. Openly discloses limits and illustrative data.'],
          ].map(([t, d]) => (
            <div key={t} className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-1.5">
              <h3 className="font-title text-title-md text-primary">{t}</h3>
              <p className="font-label text-label-sm text-dark-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
