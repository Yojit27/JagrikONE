import React, { useRef, useState } from 'react';
import type { CaseStatus, CyberCase, EvidenceItem } from '../lib/supabaseSchema';
import { AUTHORITY_ROUTES } from '../data/authorityRoutes';
import { EvidenceUploader } from '../components/EvidenceUploader';
import { SlidingPillTabs } from '../components/SlidingPillTabs';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/locales/en';

interface CasesViewProps {
  cases: CyberCase[];
  onUpdateCase: (caseId: string, updater: (c: CyberCase) => CyberCase) => void;
  onAddEvidence: (caseId: string, item: EvidenceItem) => void;
  onDeleteEvidence: (caseId: string, evidenceId: string) => void;
  onToggleEvidenceBlur?: (caseId: string, evidenceId: string) => void;
  onOpenEmergency: (affectedBank?: string) => void;
  onNewReport: () => void;
  onAwardFollowUp: () => void;
  showToast: (msg: string) => void;
}

const STAGE_META = [
  {
    num: 1 as const,
    pillLabel: '01 Report',
    name: 'Initial report',
    timing: 'Within 24 hrs; immediate if Critical',
    desc: 'Citizen reviews every line and submits directly on the official portal.',
  },
  {
    num: 2 as const,
    pillLabel: '02 Reminder',
    name: 'Gentle reminder',
    timing: '3–4 days, no response',
    desc: 'Polite follow-up draft with official portal status link. Automatically pauses if a response is recorded.',
  },
  {
    num: 3 as const,
    pillLabel: '03 Senior',
    name: 'Senior officer escalation',
    timing: '1 week, no response',
    desc: 'Supervisory / nodal officer route with full chronological history. Links general grievance page where regional contacts are unverified.',
  },
  {
    num: 4 as const,
    pillLabel: '04 Public',
    name: 'Public accountability',
    timing: '2 weeks, unresolved',
    desc: 'Factual, redacted summary naming institutions—NEVER individuals—with explicit Approve / Edit / Decline controls.',
  },
  {
    num: 5 as const,
    pillLabel: '05 RTI',
    name: 'RTI draft (your choice)',
    timing: '3 weeks, unresolved',
    desc: 'Prepared draft under the RTI Act, 2005. Honest limits: RTI obtains information, does not compel investigation, and private banks are mostly exempt.',
  },
  {
    num: 6 as const,
    pillLabel: '06 Legal Aid',
    name: 'Legal aid & pro-bono help',
    timing: '1 month, unresolved',
    desc: 'Clean exportable case file with eligible legal-aid and pro-bono options. Nothing here is legal advice.',
  },
];

const RECOVERY_CHECKLIST = [
  'Change passwords on email, banking, and UPI apps from a trusted device',
  'Enable two-factor authentication (2FA) where available',
  'Check mobile connections issued in your name on Sanchar Saathi (TAFCOP)',
  'Warn family/friends if your messaging account was impersonated',
  'Monitor bank statements for the next 30 days',
];

export function CasesView({
  cases,
  onUpdateCase,
  onAddEvidence,
  onDeleteEvidence,
  onToggleEvidenceBlur,
  onOpenEmergency,
  onNewReport,
  onAwardFollowUp,
  showToast,
}: CasesViewProps) {
  const { t } = useLanguage();
  const statusLabel = (status: CaseStatus): string => {
    const map: Record<CaseStatus, TranslationKey> = {
      'Awaiting citizen action': 'cases.status1',
      Submitted: 'cases.status2',
      'Acknowledgement recorded': 'cases.status3',
      'Response received': 'cases.status4',
      'Escalation available': 'cases.status5',
      'Resolved / Closed': 'cases.status6',
    };
    return map[status] ? t(map[status]) : status;
  };
  const [selectedId, setSelectedId] = useState<string>(cases[0]?.id || '');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [mobileCaseTab, setMobileCaseTab] = useState<'timeline' | 'ladder' | 'evidence' | 'guides'>(
    'timeline'
  );
  const [focusedStageNum, setFocusedStageNum] = useState<number>(1);
  const [summaryLang, setSummaryLang] = useState<'english' | 'original'>('english');
  const stageCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [responseText, setResponseText] = useState('');
  const [editingStage4, setEditingStage4] = useState(false);
  const [stage4Draft, setStage4Draft] = useState('');
  const [recoveryChecks, setRecoveryChecks] = useState<boolean[]>(
    RECOVERY_CHECKLIST.map(() => false)
  );

  const activeCase = cases.find((c) => c.id === selectedId) || cases[0];
  const matchedRoute = activeCase
    ? AUTHORITY_ROUTES.find((r) => r.id === activeCase.recommendedRouteId) || AUTHORITY_ROUTES[0]
    : AUTHORITY_ROUTES[0];

  const computeElapsedDays = (c: CyberCase) => {
    if (typeof c.daysElapsedOverride === 'number') return c.daysElapsedOverride;
    const ms = Date.now() - new Date(c.filedAt).getTime();
    return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
  };

  const handleRecordResponse = () => {
    if (!activeCase || !responseText.trim()) return;
    onUpdateCase(activeCase.id, (c) => ({
      ...c,
      status: 'Response received' as CaseStatus,
      responseNote: responseText.trim(),
      events: [
        ...c.events,
        {
          id: `ev-${Date.now()}`,
          caseId: c.id,
          dayLabel: `Day ${computeElapsedDays(c)}`,
          title: 'Authority response recorded (ladder paused)',
          detail: responseText.trim(),
          timestamp: 'Just now',
          type: 'response',
        },
      ],
      stages: c.stages.map((s) =>
        s.status === 'active' ? { ...s, status: 'paused' } : s
      ),
    }));
    setResponseText('');
    onAwardFollowUp();
    showToast('Response recorded. Next escalation stage paused.');
  };

  const handleResolve = () => {
    if (!activeCase) return;
    onUpdateCase(activeCase.id, (c) => ({
      ...c,
      status: 'Resolved / Closed',
      events: [
        ...c.events,
        {
          id: `ev-${Date.now()}`,
          caseId: c.id,
          dayLabel: `Day ${computeElapsedDays(c)}`,
          title: 'Case marked Resolved / Closed',
          detail: 'Escalation ladder stopped. Any public accountability preview removed.',
          timestamp: 'Just now',
          type: 'resolved',
        },
      ],
      stages: c.stages.map((s) =>
        s.stageNumber === 4
          ? { ...s, status: 'hidden', publicAccountabilityChoice: 'declined' }
          : s.status === 'active' || s.status === 'paused'
          ? { ...s, status: 'completed' }
          : s
      ),
    }));
    onAwardFollowUp();
    showToast('Case marked Resolved / Closed.');
  };

  const handleStage4Choice = (choice: 'approved' | 'declined' | 'edited') => {
    if (!activeCase) return;
    onUpdateCase(activeCase.id, (c) => ({
      ...c,
      stages: c.stages.map((s) =>
        s.stageNumber === 4
          ? {
              ...s,
              publicAccountabilityChoice: choice,
              publicAccountabilityDraft:
                choice === 'edited' ? stage4Draft : s.publicAccountabilityDraft,
            }
          : s
      ),
    }));
    setEditingStage4(false);
    showToast(
      choice === 'approved'
        ? 'Public redacted summary approved locally (no personal data shown).'
        : choice === 'edited'
        ? 'Updated public summary draft saved.'
        : 'Public accountability step declined.'
    );
  };

  const stage4State = activeCase?.stages.find((s) => s.stageNumber === 4);

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-3 md:gap-4 lg:gap-5">
        <div className="flex flex-col gap-1 sm:gap-gutter-xs max-w-2xl">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('cases.eyebrow')}
          </span>
          <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface">
            {t('cases.title')}
          </h1>
          <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
            Neutral statuses never assume authority bad faith. Platform milestones are guidance—<strong className="text-dark-on-surface">not statutory legal deadlines</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 h-9 md:h-11 px-3 md:px-5 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-[12.5px] md:text-[14px] font-semibold hover:border-primary"
          >
            <span className="material-symbols-outlined text-[16px] sm:text-title-md" aria-hidden="true">
              print
            </span>
            <span>{t('cases.printBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onNewReport}
            className="inline-flex items-center gap-1.5 h-9 md:h-11 px-3 md:px-5 rounded-sm bg-primary text-on-primary font-label text-[12.5px] md:text-[14px] font-semibold hover:bg-lime-soft"
          >
            <span className="material-symbols-outlined text-[16px] sm:text-title-md" aria-hidden="true">
              add
            </span>
            <span>{t('cases.newReport')}</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline">
        {/* Case List Sidebar (compact rows on < lg; hidden while inspecting detail on < lg) */}
        <aside
          className={`${
            mobileShowDetail ? 'hidden lg:block' : 'block'
          } lg:col-span-4 bg-dark-card divide-y divide-dark-outline`}
        >
          <div className="px-3 py-2 sm:p-gutter-md font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-dark-muted uppercase">
            {t('cases.yourCases')} ({cases.length})
          </div>
          {cases.map((c) => {
            const selected = activeCase?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedId(c.id);
                  setMobileShowDetail(true);
                  setMobileCaseTab('timeline');
                }}
                className={`w-full px-3 py-2.5 lg:p-5 text-left flex flex-col gap-1 lg:gap-2 transition-colors ${
                  selected ? 'lg:bg-dark-elevated hover:bg-dark-elevated/60' : 'hover:bg-dark-elevated/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`px-1.5 py-0.5 rounded-sm font-mono text-[9.5px] md:text-[11px] tracking-[0.04em] shrink-0 ${
                        c.severity === 'CRITICAL'
                          ? 'bg-danger text-on-danger'
                          : c.severity === 'HIGH'
                          ? 'bg-warn text-on-primary'
                          : c.severity === 'MEDIUM'
                          ? 'bg-primary text-on-primary'
                          : 'bg-safe text-on-safe'
                      }`}
                    >
                      {c.severity}
                    </span>
                    <span className="lg:hidden font-title text-[13px] leading-snug font-semibold text-dark-on-card truncate">
                      {c.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-[10px] md:text-[11.5px] text-primary tabular-nums">
                      Day {computeElapsedDays(c)}
                    </span>
                    <span
                      className="lg:hidden material-symbols-outlined text-[16px] text-dark-muted"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </div>
                <span className="hidden lg:block font-title text-[16px] leading-[1.3] font-semibold text-dark-on-card">
                  {c.title}
                </span>
                <span className="font-label text-[11px] lg:text-[12.5px] leading-[1.35] text-dark-muted truncate">
                  {statusLabel(c.status)}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Active Case Detail */}
        {activeCase && (
          <section
            className={`${
              mobileShowDetail ? 'flex' : 'hidden lg:flex'
            } lg:col-span-8 p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl flex-col gap-3 sm:gap-gutter-lg bg-dark-surface`}
          >
            {/* Mobile-only back bar */}
            <div className="lg:hidden flex items-center justify-between gap-2 pb-1">
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  arrow_back
                </span>
                <span>All Cases ({cases.length})</span>
              </button>
              <span className="font-mono text-[10px] text-dark-muted tabular-nums">
                Day {computeElapsedDays(activeCase)}
              </span>
            </div>

            {/* Case Header Card */}
            <div className="p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2 sm:gap-3 md:gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-dark-elevated border border-primary/40 font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary">
                    {statusLabel(activeCase.status)}
                  </span>
                  {activeCase.isIllustrativeDemo && (
                    <span className="font-mono text-[10px] md:text-[11.5px] text-warn uppercase">
                      Illustrative demo case
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted tabular-nums">
                  Elapsed: Day {computeElapsedDays(activeCase)} since filing
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-card">
                  {activeCase.title}
                </h2>
                {activeCase.originalDescription && (
                  <SlidingPillTabs
                    size="sm"
                    ariaLabel="Toggle case description language"
                    activeId={summaryLang}
                    onChange={(id) => setSummaryLang(id === 'original' ? 'original' : 'english')}
                    items={[
                      { id: 'english', label: t('tr.toggleEnglish') },
                      { id: 'original', label: t('tr.toggleOriginal') },
                    ]}
                  />
                )}
              </div>
              <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted whitespace-pre-wrap">
                {summaryLang === 'original' && activeCase.originalDescription
                  ? activeCase.originalDescription
                  : activeCase.summary}
              </p>
              <div className="flex flex-wrap gap-x-3 sm:gap-x-4 gap-y-1 font-mono text-[10px] md:text-[11.5px] text-dark-muted pt-1">
                <span>Route: {matchedRoute.primaryAuthority}</span>
                <span>·</span>
                <span>Ack: {activeCase.acknowledgementNumber || 'Not recorded yet'}</span>
                <span>·</span>
                <span>Loss: {activeCase.lossRange}</span>
                {activeCase.affectedBank && (
                  <>
                    <span>·</span>
                    <span className="text-dark-on-card">
                      {t('bank.draftLabel')}: {activeCase.affectedBank}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Mobile-only 1-row sub-tab bar inside open Case */}
            <div
              role="tablist"
              aria-label="Case detail sections"
              className="md:hidden grid grid-cols-4 gap-1 p-1 rounded-full bg-dark-card border border-dark-outline"
            >
              {(
                [
                  ['timeline', 'Timeline'],
                  ['ladder', 'Ladder'],
                  ['evidence', 'Evidence'],
                  ['guides', 'Guides'],
                ] as const
              ).map(([id, label]) => {
                const active = mobileCaseTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMobileCaseTab(id)}
                    className={`h-8 px-1 rounded-full font-mono text-[10.5px] font-medium transition-colors truncate ${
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

            {/* Six-Stage Case-Aware Escalation Ladder */}
            <div
              className={`${
                mobileCaseTab === 'ladder' ? 'flex' : 'hidden md:flex'
              } flex-col gap-2 sm:gap-3 md:gap-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                <h3 className="font-title text-[15px] sm:text-title-lg font-semibold text-dark-on-surface">
                  {t('cases.ladderTitle')}
                </h3>
                <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted">
                  Guidance milestones · Not statutory deadlines
                </span>
              </div>

              {/* Sliding Oval Stage Selector Bar */}
              <div className="min-w-0">
                <SlidingPillTabs
                  size="sm"
                  ariaLabel="Case escalation stage selector"
                  activeId={String(focusedStageNum)}
                  onChange={(id) => {
                    const num = Number(id);
                    setFocusedStageNum(num);
                    stageCardRefs.current[num]?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'nearest',
                    });
                  }}
                  items={STAGE_META.filter((m) => {
                    const st = activeCase.stages.find((s) => s.stageNumber === m.num);
                    return st && st.status !== 'hidden';
                  }).map((m) => ({
                    id: String(m.num),
                    label: m.pillLabel,
                  }))}
                />
              </div>

              <div className="flex flex-col gap-gutter-xs">
                {STAGE_META.map((meta) => {
                  const st = activeCase.stages.find((s) => s.stageNumber === meta.num);
                  if (!st || st.status === 'hidden') return null;
                  const isFocused = focusedStageNum === meta.num;
                  const statusColor =
                    st.status === 'completed'
                      ? 'bg-safe text-on-safe'
                      : st.status === 'active'
                      ? 'bg-primary text-on-primary'
                      : st.status === 'paused'
                      ? 'bg-warn text-on-primary'
                      : 'bg-dark-elevated text-dark-muted border border-dark-outline';

                  return (
                    <div
                      key={meta.num}
                      ref={(el) => {
                        stageCardRefs.current[meta.num] = el;
                      }}
                      onClick={() => setFocusedStageNum(meta.num)}
                      className={`p-3 sm:p-4 md:p-5 rounded-sm bg-dark-card border transition-colors flex flex-col gap-2 sm:gap-3 md:gap-4 ${
                        isFocused
                          ? 'border-primary bg-dark-elevated/35'
                          : 'border-dark-outline hover:border-primary/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2 sm:gap-3">
                          <span className="font-mono text-[10px] md:text-[11.5px] text-primary mt-0.5">
                            0{meta.num}
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] leading-[1.3] font-semibold text-dark-on-card">
                              {meta.name}
                            </span>
                            <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted">
                              {meta.timing}
                            </span>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-sm font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] uppercase ${statusColor}`}>
                          {st.status}
                        </span>
                      </div>

                      <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted pl-5 sm:pl-7">{meta.desc}</p>

                      {meta.num === 3 && (
                        <div className="pl-7">
                          <a
                            href={matchedRoute.grievancePageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline"
                          >
                            <span>Open official grievance page (fallback if regional contact unverified)</span>
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              open_in_new
                            </span>
                          </a>
                        </div>
                      )}

                      {/* Private Bank / RBI Integrated Ombudsman Dispute Draft (Stages 1–3) */}
                      {(meta.num === 1 || meta.num === 2 || meta.num === 3) &&
                        (activeCase.moneyLost || activeCase.affectedBank) && (() => {
                          const bankName = activeCase.affectedBank || 'Your Bank / Payment App';
                          const stageHeading =
                            meta.num === 1
                              ? 'Disputed Transaction Freeze Request'
                              : meta.num === 2
                              ? 'Follow-up Reminder (No Response)'
                              : 'Escalation to Principal Nodal Officer / RBI Integrated Ombudsman';
                          const disputeDraft = `TO: ${meta.num === 3 ? `${bankName} Principal Nodal Officer / RBI Integrated Ombudsman (cms.rbi.org.in)` : `${bankName} Fraud / Dispute Desk`}\nSUBJECT: ${stageHeading} — ${activeCase.category}\nDATE: ${new Date().toISOString().slice(0, 10)}\n${t('bank.draftLabel')}: ${bankName}\nFINANCIAL LOSS RANGE: ${activeCase.lossRange}\nNCRP / ACK REF: ${activeCase.acknowledgementNumber || 'Pending / dial 1930'}\n\nSUMMARY:\n${activeCase.summary}\n\nREQUEST: Please log this unauthorized/scam transaction dispute, preserve transaction logs, and share a written complaint reference number. (Note: Account number, card number, CVV, PIN, and OTP are intentionally omitted here.)`;
                          return (
                            <div className="ml-7 p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-primary uppercase">
                                  {t('bank.disputeTitle')} · Stage 0{meta.num}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard?.writeText(disputeDraft).catch(() => {});
                                    showToast('Bank / RBI dispute draft copied to clipboard.');
                                  }}
                                  className="font-mono text-[11px] text-dark-on-card hover:text-primary"
                                >
                                  Copy draft
                                </button>
                              </div>
                              <pre className="p-2.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[11px] text-dark-on-surface whitespace-pre-wrap leading-relaxed">
                                {disputeDraft}
                              </pre>
                            </div>
                          );
                        })()}

                      {/* Stage 4 Approve / Edit / Decline Controls */}
                      {meta.num === 4 && stage4State && (
                        <div className="ml-7 p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2">
                          <span className="font-mono text-mono-sm text-primary uppercase">
                            Public accountability preview (no personal data · institutions only)
                          </span>
                          {editingStage4 ? (
                            <div className="flex flex-col gap-2">
                              <textarea
                                rows={3}
                                value={stage4Draft}
                                onChange={(e) => setStage4Draft(e.target.value)}
                                className="w-full p-2.5 rounded-sm bg-dark-card border border-dark-outline font-body text-body-md text-dark-on-card"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStage4Choice('edited')}
                                  className="px-3 py-1.5 rounded-sm bg-primary text-on-primary font-label text-label-sm"
                                >
                                  Save edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStage4(false)}
                                  className="px-3 py-1.5 rounded-sm bg-dark-elevated text-dark-on-elevated font-label text-label-sm"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="font-body text-body-md text-dark-on-surface">
                                {stage4State.publicAccountabilityDraft}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleStage4Choice('approved')}
                                  className="px-3 py-1.5 rounded-sm bg-safe text-on-safe font-label text-label-sm"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStage4Draft(stage4State.publicAccountabilityDraft || '');
                                    setEditingStage4(true);
                                  }}
                                  className="px-3 py-1.5 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStage4Choice('declined')}
                                  className="px-3 py-1.5 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-label-sm"
                                >
                                  Decline
                                </button>
                                <span className="font-mono text-mono-sm text-dark-muted ml-auto">
                                  Choice: {stage4State.publicAccountabilityChoice || 'pending'}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      {/* Stage 5 RTI Act 2005 Honest Limits Box */}
                      {meta.num === 5 && (
                        <div className="ml-7 p-gutter-md rounded-sm bg-warn-surface border border-warn text-on-warn-surface flex flex-col gap-1">
                          <span className="font-mono text-mono-sm uppercase">
                            Honest limits · RTI Act, 2005
                          </span>
                          <p className="font-label text-label-sm">
                            RTI helps obtain factual <em>information</em> about public-authority complaint status. It does not compel a particular investigation outcome, and private banks/platforms are mostly outside RTI scope. Citizen chooses whether to file.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Citizen Controls: Record Response & Resolve */}
            <div
              className={`${
                mobileCaseTab === 'timeline' || mobileCaseTab === 'guides'
                  ? 'flex'
                  : 'hidden md:flex'
              } no-print p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex-col gap-2.5 sm:gap-gutter-sm`}
            >
              <h3 className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] font-semibold text-dark-on-card">
                Update case status
              </h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder="Record an authority response (pauses next escalation stage)..."
                  className="flex-1 py-2 md:py-2.5 px-3 md:h-11 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[13px] md:text-[14.5px] focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRecordResponse}
                  className="h-9 md:h-11 px-3 md:px-5 rounded-sm bg-primary text-on-primary font-label text-[12.5px] md:text-[14px] font-semibold whitespace-nowrap"
                >
                  {t('cases.recordResponse')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleResolve}
                  className="h-9 md:h-11 px-3 md:px-5 rounded-sm bg-safe text-on-safe font-label text-[12.5px] md:text-[14px] font-semibold"
                >
                  {t('cases.markResolved')}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenEmergency(activeCase.affectedBank)}
                  className="h-9 md:h-11 px-3 md:px-5 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-[12.5px] md:text-[14px] font-semibold"
                >
                  Open Golden-Hour 1930 Guide
                </button>
              </div>
            </div>

            {/* Timeline Log */}
            <div
              className={`${
                mobileCaseTab === 'timeline' ? 'flex' : 'hidden md:flex'
              } flex-col gap-2`}
            >
              <h3 className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] font-semibold text-dark-on-surface">
                Case timeline
              </h3>
              <div className="divide-y divide-dark-outline border border-dark-outline rounded-sm bg-dark-card">
                {activeCase.events.map((ev) => (
                  <div key={ev.id} className="p-3 sm:p-4 md:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-2">
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      <span className="font-mono text-[10px] md:text-[11.5px] text-primary w-12 sm:w-14 shrink-0">
                        {ev.dayLabel}
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] leading-[1.3] font-semibold text-dark-on-card">
                          {ev.title}
                        </span>
                        <span className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">{ev.detail}</span>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted shrink-0">
                      {ev.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Private Evidence Vault */}
            <div
              className={`${
                mobileCaseTab === 'evidence' ? 'flex' : 'hidden md:flex'
              } p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex-col gap-2.5 sm:gap-gutter-sm`}
            >
              <EvidenceUploader
                items={activeCase.evidence}
                maxFiles={5}
                title={t('cases.vaultTitle')}
                subtitle="Drag & drop, pick up to 5 screenshots, capture via mobile camera, or paste (Ctrl+V / Cmd+V). Click any image for full-screen preview."
                onAddItems={(newItems) => {
                  newItems.forEach((s) => {
                    onAddEvidence(activeCase.id, {
                      id: s.id,
                      caseId: activeCase.id,
                      label: s.label,
                      type: 'screenshot',
                      redactedPreview: s.blurSensitive,
                      blurSensitive: s.blurSensitive,
                      sizeBytes: s.sizeBytes,
                      uploadedAt: s.uploadedAt,
                      dataUrl: s.dataUrl,
                    });
                  });
                }}
                onRemoveItem={(id) => onDeleteEvidence(activeCase.id, id)}
                onToggleBlurItem={
                  onToggleEvidenceBlur
                    ? (id) => onToggleEvidenceBlur(activeCase.id, id)
                    : undefined
                }
                onError={showToast}
              />
            </div>

            {/* Post-Scam Recovery Checklist */}
            <div
              className={`${
                mobileCaseTab === 'guides' ? 'flex' : 'hidden md:flex'
              } p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex-col gap-2 sm:gap-3 md:gap-4`}
            >
              <h3 className="font-title text-[13.5px] sm:text-[14.5px] md:text-[16px] font-semibold text-dark-on-card">
                {t('cases.recoveryTitle')}
              </h3>
              <div className="flex flex-col gap-1">
                {RECOVERY_CHECKLIST.map((item, idx) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      setRecoveryChecks((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    className="flex items-start sm:items-center gap-2 text-left py-1 text-dark-on-card hover:text-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-primary text-[18px] sm:text-title-md shrink-0 mt-0.5 sm:mt-0" aria-hidden="true">
                      {recoveryChecks[idx] ? 'check_box' : 'check_box_outline_blank'}
                    </span>
                    <span className={`font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.4] md:leading-[1.55] ${recoveryChecks[idx] ? 'line-through text-dark-muted' : ''}`}>
                      {item}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
