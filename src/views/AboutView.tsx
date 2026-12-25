import React from 'react';
import type { NavTab } from '../lib/supabaseSchema';
import { useLanguage } from '../i18n/LanguageContext';

interface AboutViewProps {
  onSelectTab: (tab: NavTab) => void;
}

const GAPS = [
  {
    index: '01 / BEFORE',
    title: 'No way to check first',
    body: 'Citizens receive urgent calls, SMS links, and QR requests with no calm, plain-language second opinion before money moves.',
  },
  {
    index: '02 / DURING',
    title: 'No clear route',
    body: 'Victims face fragmented portals. JagrikONE routes each incident to the right channel: 1930, NCRP, Chakshu, TRAI, RBI, SEBI, or Sanchar Saathi.',
  },
  {
    index: '03 / AFTER',
    title: 'No follow-up',
    body: 'After filing, cases often feel forgotten. Our structured 6-stage escalation ladder and private evidence vault keep every milestone visible.',
  },
];

const PILLARS = [
  {
    num: '01',
    title: 'Cyber Threat Intelligence',
    desc: 'Coarse community scam signals aggregated in 24-hour bundles on a 500m radius Threat Map across density, velocity, and script-similarity layers.',
  },
  {
    num: '02',
    title: 'Unified Reporting',
    desc: 'One guided assistant that structures your incident, redacts sensitive digits, checks severity, and previews the routed authority before you submit.',
  },
  {
    num: '03',
    title: 'Complaint Accountability',
    desc: 'Clear Day 0 → Day 30 follow-up stages with polite reminders, senior escalation drafts, and optional public accountability templates.',
  },
  {
    num: '04',
    title: 'Community Protection',
    desc: 'Strictly anonymized reports labeled Anonymous Citizen visible immediately from report #1 in 24-hour accumulation bundles, plus Family Circle support.',
  },
];

const PRINCIPLES = [
  {
    title: 'Citizen in control',
    detail: 'AI prepares; citizen approves every action.',
  },
  {
    title: 'Explain, do not just decide',
    detail: 'Plain-language reasons, never bare scores.',
  },
  {
    title: 'Honest uncertainty',
    detail: 'Says "I cannot be sure" and leans cautious.',
  },
  {
    title: 'Privacy by default',
    detail: 'Anonymized public reports, auto-redaction, rounded area locations, deletable uploads.',
  },
  {
    title: 'Independent and transparent',
    detail: 'Not a government portal; open about limits.',
  },
];

interface DraftingRow {
  shortTitle: string;
  shortAuth: string;
  whatHappened: React.ReactNode;
  whereToDraft: React.ReactNode;
  whatWeDraft: React.ReactNode;
  howItMovesNext: React.ReactNode;
}

const DRAFTING_ROWS: DraftingRow[] = [
  {
    shortTitle: 'Money lost online',
    shortAuth: '1930 + NCRP',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Money lost online</strong> (UPI, card, net banking)
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-danger">1930</strong> Helpline +{' '}
        <strong className="text-primary">NCRP</strong> (National Cybercrime Reporting Portal) + your
        bank
      </>
    ),
    whatWeDraft:
      'Ready-to-file incident summary, transaction timeline, bank freeze checklist & attached screenshot evidence list',
    howItMovesNext: (
      <>
        <strong className="text-danger">Immediate 1930 emergency screen</strong> (never waits 24
        hrs) + case tracked in <span className="font-mono text-mono-sm text-primary">My Cases</span>
      </>
    ),
  },
  {
    shortTitle: 'Suspicious call / SMS',
    shortAuth: 'Chakshu',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Suspicious call, SMS or WhatsApp</strong> (no money
        lost)
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-primary">Chakshu</strong> (Sanchar Saathi, Dept. of
        Telecommunications)
      </>
    ),
    whatWeDraft:
      'Structured report with the message/link, contact method, red flags found & English translation if spoken',
    howItMovesNext: (
      <>
        Enters <strong className="text-dark-on-surface">24-hour accumulation</strong> so matching
        reports bundle together before going to <span className="font-mono text-primary">Chakshu</span>
      </>
    ),
  },
  {
    shortTitle: 'Spam / promo calls',
    shortAuth: 'TRAI DND',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Unwanted spam / promo calls &amp; SMS</strong>
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-primary">TRAI</strong> (DND complaint route)
      </>
    ),
    whatWeDraft: 'Clean DND spam complaint summary with date, time & message details',
    howItMovesNext: (
      <>
        Bundles over <strong className="text-dark-on-surface">24 hours</strong> and routes to{' '}
        <span className="font-mono text-primary">TRAI</span>
      </>
    ),
  },
  {
    shortTitle: 'Bank / UPI dispute',
    shortAuth: 'Bank → RBI',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Dispute with a bank or payment app</strong>
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-dark-on-surface">Your Bank first</strong>, then{' '}
        <strong className="text-primary">RBI</strong> Integrated Ombudsman
      </>
    ),
    whatWeDraft:
      'Polite bank dispute letter first, then an Ombudsman escalation draft with your full timeline if unresolved',
    howItMovesNext: 'Tracks wait time and reminds you when escalation opens',
  },
  {
    shortTitle: 'Fake investment scam',
    shortAuth: 'SEBI + NCRP',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Fake investment, trading or stock scam</strong>
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-primary">SEBI</strong> (+{' '}
        <strong className="text-primary">NCRP</strong> if money was lost)
      </>
    ),
    whatWeDraft:
      'Structured complaint with platform/link details, payment history & evidence bundle',
    howItMovesNext: (
      <>
        Immediate <span className="font-mono text-danger">1930</span> /{' '}
        <span className="font-mono text-primary">NCRP</span> guidance if money moved;{' '}
        <span className="font-mono text-primary">SEBI</span> draft ready to review
      </>
    ),
  },
  {
    shortTitle: 'Hacked social account',
    shortAuth: 'Platform',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Hacked or fake social-media account</strong>
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-dark-on-surface">That platform&apos;s reporting tool</strong> (+{' '}
        <strong className="text-primary">NCRP</strong> for fraud/abuse)
      </>
    ),
    whatWeDraft: 'Account-recovery & impersonation report draft with evidence checklist',
    howItMovesNext: 'You review & submit directly on the platform',
  },
  {
    shortTitle: 'Lost phone / SIM misuse',
    shortAuth: 'Sanchar Saathi',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Lost phone or misused SIM card</strong>
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-primary">Sanchar Saathi</strong> (blocking &amp; SIM check)
      </>
    ),
    whatWeDraft: 'Short SIM/device misuse summary + checklist to verify active connections',
    howItMovesNext: 'Guides blocking first, then police complaint if needed',
  },
  {
    shortTitle: 'Stuck complaint',
    shortAuth: 'Escalation',
    whatHappened: (
      <>
        <strong className="text-dark-on-surface">Complaint stuck with no reply</strong> (follow-up
        stages)
      </>
    ),
    whereToDraft: (
      <>
        <strong className="text-dark-on-surface">Senior / Nodal Officer</strong>,{' '}
        <strong className="text-dark-on-surface">Public Notice</strong> (redacted),{' '}
        <strong className="text-primary">RTI Act 2005</strong>, or{' '}
        <strong className="text-dark-on-surface">Legal Aid</strong>
      </>
    ),
    whatWeDraft:
      'Polite reminder draft (Stage 2), escalation letter with history (Stage 3), redacted awareness draft (Stage 4), editable RTI draft (Stage 5), or full exportable case file (Stage 6)',
    howItMovesNext: (
      <>
        Every stage requires <strong className="text-dark-on-surface">your explicit approval</strong>{' '}
        — nothing is ever sent silently
      </>
    ),
  },
];

export function AboutView({ onSelectTab }: AboutViewProps) {
  const { t } = useLanguage();
  const [mobileTab, setMobileTab] = React.useState<'about' | 'drafting' | 'urgency'>('about');
  const [expandedDraftIdx, setExpandedDraftIdx] = React.useState<number | null>(null);
  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline min-w-0">
      {/* Hero Header */}
      <section className="px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 flex flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5 bg-dark-surface">
        <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
          {t('about.eyebrow')}
        </span>
        <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface max-w-4xl text-balance">
          {t('about.title')}
        </h1>
        <p className="font-mono text-[10px] md:text-[11.5px] text-primary uppercase tracking-widest">
          {t('about.tagline')}
        </p>
        <p className="font-body text-[12.5px] sm:text-[14px] md:text-[15px] lg:text-body-lg leading-[1.45] md:leading-[1.55] text-dark-muted max-w-3xl">
          JagrikONE is an independent civic-tech initiative by <strong className="text-dark-on-surface">Team Heisenbug</strong> designed to close the cyber-fraud gap—giving students, families, and senior citizens one calm place to verify suspicious requests, prepare structured complaints, and track follow-up without jargon or panic.
        </p>
      </section>

      {/* Mobile-only 1-row sub-tab bar */}
      <div className="md:hidden sticky top-[52px] sm:top-14 z-20 px-3 py-2 bg-dark-card/95 backdrop-blur border-b border-dark-outline">
        <div
          role="tablist"
          aria-label="About sections"
          className="grid grid-cols-3 gap-1 p-1 rounded-full bg-dark-surface border border-dark-outline"
        >
          {(
            [
              ['about', 'About'],
              ['drafting', 'Drafting'],
              ['urgency', 'Urgency'],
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

      {/* The 3 Gaps We Close */}
      <section
        className={`${
          mobileTab === 'about' ? 'flex' : 'hidden md:flex'
        } flex-col divide-y divide-dark-outline`}
      >
        <div className="px-3.5 py-3 sm:p-gutter-lg lg:px-gutter-xl bg-dark-card">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('about.gapsTitle')}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-dark-outline bg-dark-surface">
          {GAPS.map((gap) => (
            <article key={gap.index} className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-sm min-w-0">
              <span className="font-mono text-mono-sm text-primary">{gap.index}</span>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                {gap.title}
              </h2>
              <p className="font-body text-body-md text-dark-muted">{gap.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* The Four Pillars (2x2 Grid) */}
      <section
        className={`${
          mobileTab === 'about' ? 'flex' : 'hidden md:flex'
        } flex-col divide-y divide-dark-outline`}
      >
        <div className="p-gutter-lg lg:px-gutter-xl bg-dark-card">
          <span className="font-mono text-mono-sm text-primary uppercase">
            {t('about.pillarsTitle')}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y divide-dark-outline bg-dark-surface">
          {PILLARS.map((pillar, i) => (
            <article
              key={pillar.num}
              className={`p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-xs min-w-0 ${
                i % 2 === 0 ? 'md:border-r md:border-dark-outline' : ''
              }`}
            >
              <span className="font-mono text-mono-sm text-primary">{pillar.num}</span>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                {pillar.title}
              </h2>
              <p className="font-body text-body-md text-dark-muted">{pillar.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Design Principles (5 Crisp Rows) */}
      <section
        className={`${
          mobileTab === 'about' ? 'flex' : 'hidden md:flex'
        } flex-col divide-y divide-dark-outline`}
      >
        <div className="p-gutter-lg lg:px-gutter-xl bg-dark-card">
          <span className="font-mono text-mono-sm text-primary uppercase">
            {t('about.principlesTitle')}
          </span>
        </div>
        <div className="divide-y divide-dark-outline bg-dark-surface">
          {PRINCIPLES.map((item, idx) => (
            <div
              key={item.title}
              className="px-gutter-lg lg:px-gutter-xl py-gutter-md grid grid-cols-1 md:grid-cols-12 gap-gutter-xs md:gap-gutter-md items-center"
            >
              <span className="md:col-span-1 font-mono text-mono-sm text-primary">
                0{idx + 1}
              </span>
              <h3 className="md:col-span-4 font-title text-title-md text-dark-on-surface">
                {item.title}
              </h3>
              <p className="md:col-span-7 font-body text-body-md text-dark-muted">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Where We Draft & What We Draft Table */}
      <section
        className={`${
          mobileTab === 'drafting' ? 'flex' : 'hidden md:flex'
        } flex-col divide-y divide-dark-outline`}
      >
        <div className="p-gutter-lg lg:px-gutter-xl bg-dark-card flex flex-col gap-2">
          <span className="font-mono text-mono-sm text-primary uppercase">
            HOW DRAFTING WORKS
          </span>
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            {t('about.draftTitle')}
          </h2>
          <p className="font-body text-body-md text-dark-muted max-w-3xl">
            You never have to guess which portal or office to write to. JagrikONE prepares the right
            draft in plain English, and you stay in control before anything goes out.
          </p>
        </div>

        {/* Desktop / Tablet Full-Width Architectural Table */}
        <div className="hidden md:block overflow-x-auto bg-dark-surface">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-dark-outline bg-dark-card/50 font-mono text-mono-sm text-primary uppercase">
                <th className="px-gutter-lg lg:px-gutter-xl py-3.5 w-[22%]">{t('about.colWhatHappened')}</th>
                <th className="px-gutter-md py-3.5 w-[22%]">{t('about.colWhereToDraft')}</th>
                <th className="px-gutter-md py-3.5 w-[31%]">{t('about.colWhatWeDraft')}</th>
                <th className="px-gutter-lg lg:px-gutter-xl py-3.5 w-[25%]">{t('about.colHowNext')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-outline font-body text-body-md align-top">
              {DRAFTING_ROWS.map((row, idx) => (
                <tr key={idx} className="hover:bg-dark-card/40 transition-colors">
                  <td className="px-gutter-lg lg:px-gutter-xl py-4 text-dark-on-card">
                    {row.whatHappened}
                  </td>
                  <td className="px-gutter-md py-4 text-dark-on-card">{row.whereToDraft}</td>
                  <td className="px-gutter-md py-4 text-dark-muted">{row.whatWeDraft}</td>
                  <td className="px-gutter-lg lg:px-gutter-xl py-4 text-dark-muted">
                    {row.howItMovesNext}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Collapsible 1-line Accordion Rows */}
        <div className="md:hidden divide-y divide-dark-outline bg-dark-surface">
          {DRAFTING_ROWS.map((row, idx) => {
            const isOpen = expandedDraftIdx === idx;
            return (
              <article key={idx} className="flex flex-col">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedDraftIdx(isOpen ? null : idx)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-dark-card/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="font-mono text-[10.5px] text-primary shrink-0 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="font-title text-[13px] font-medium text-dark-on-surface truncate">
                      {row.shortTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded-sm bg-dark-card border border-primary/40 font-mono text-[9.5px] text-primary whitespace-nowrap">
                      → {row.shortAuth}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-primary' : ''
                      }`}
                      aria-hidden="true"
                    >
                      expand_more
                    </span>
                  </div>
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-3 pt-2 bg-dark-card/30 border-t border-dark-outline/60 flex flex-col gap-2">
                    <p className="font-body text-[12.5px] leading-snug text-dark-on-card">
                      {row.whatHappened} → {row.whereToDraft}
                    </p>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-[10px] text-dark-muted uppercase">
                        What we draft
                      </span>
                      <p className="font-body text-[12px] leading-snug text-dark-muted">
                        {row.whatWeDraft}
                      </p>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-[10px] text-dark-muted uppercase">
                        Next step
                      </span>
                      <p className="font-body text-[12px] leading-snug text-dark-muted">
                        {row.howItMovesNext}
                      </p>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <div className="px-gutter-lg lg:px-gutter-xl py-3.5 bg-dark-card/60 flex items-start gap-2">
          <span
            className="material-symbols-outlined text-title-md text-primary shrink-0 mt-0.5"
            aria-hidden="true"
          >
            translate
          </span>
          <p className="font-label text-label-sm text-dark-muted">
            Voice reports spoken in another language must be translated to English and confirmed by
            you before dispatch.
          </p>
        </div>
      </section>

      {/* How Urgency (Severity) Is Decided */}
      <section
        className={`${
          mobileTab === 'urgency' ? 'flex' : 'hidden md:flex'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl bg-dark-surface flex-col gap-4 sm:gap-gutter-lg`}
      >
        <div className="flex flex-col gap-gutter-xs max-w-3xl">
          <span className="font-mono text-mono-sm text-primary uppercase">
            {t('about.sevEyebrow')}
          </span>
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            {t('about.sevTitle')}
          </h2>
          <p className="font-body text-body-md text-dark-muted">
            {t('about.sevIntro')}
          </p>
        </div>

        <div className="border border-dark-outline bg-dark-card overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-dark-outline">
            {[
              {
                key: 'critical',
                badgeClass: 'bg-danger text-on-danger',
                label: t('about.sevCriticalLabel'),
                trigger: t('about.sevCriticalTrigger'),
                action: t('about.sevCriticalAction'),
              },
              {
                key: 'high',
                badgeClass: 'bg-warn text-on-primary',
                label: t('about.sevHighLabel'),
                trigger: t('about.sevHighTrigger'),
                action: t('about.sevHighAction'),
              },
              {
                key: 'medium',
                badgeClass: 'bg-dark-elevated text-primary border border-primary/45',
                label: t('about.sevMediumLabel'),
                trigger: t('about.sevMediumTrigger'),
                action: t('about.sevMediumAction'),
              },
              {
                key: 'low',
                badgeClass: 'bg-safe text-on-safe',
                label: t('about.sevLowLabel'),
                trigger: t('about.sevLowTrigger'),
                action: t('about.sevLowAction'),
              },
            ].map((tier, idx) => (
              <div
                key={tier.key}
                className={`p-2.5 sm:p-gutter-md lg:p-gutter-lg flex flex-col gap-1.5 sm:gap-gutter-sm ${
                  idx < 2 ? 'border-b lg:border-b-0 border-dark-outline' : ''
                } ${idx % 2 === 0 ? 'border-r lg:border-r-0 border-dark-outline' : ''}`}
              >
                <span
                  className={`self-start font-mono text-[10px] sm:text-mono-sm uppercase px-1.5 sm:px-2 py-0.5 rounded-xs ${tier.badgeClass}`}
                >
                  {tier.label}
                </span>
                <p className="font-body text-[12px] sm:text-body-md text-dark-on-surface font-medium italic leading-snug">
                  {tier.trigger}
                </p>
                <p className="font-label text-[11px] sm:text-label-sm text-dark-muted mt-auto flex items-start gap-1 leading-snug">
                  <span className="text-primary shrink-0" aria-hidden="true">
                    →
                  </span>
                  <span>{tier.action}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="px-gutter-md lg:px-gutter-lg py-3 border-t border-dark-outline bg-dark-surface/60 flex items-center gap-2">
            <span
              className="material-symbols-outlined text-title-md text-primary shrink-0"
              aria-hidden="true"
            >
              info
            </span>
            <p className="font-label text-label-sm text-dark-muted">
              {t('about.sevNote')}
            </p>
          </div>
        </div>
      </section>

      {/* Disclaimer & Team Credit + Quick Actions */}
      <section
        className={`${
          mobileTab === 'about' ? 'flex' : 'hidden md:flex'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl bg-dark-surface flex-col gap-4 sm:gap-gutter-lg`}
      >
        <div className="p-gutter-lg rounded-sm bg-danger-surface/40 border border-danger/50 flex flex-col gap-gutter-xs">
          <span className="font-mono text-mono-sm text-danger uppercase">
            {t('about.disclaimerTitle')}
          </span>
          <p className="font-body text-body-md text-on-danger-surface">
            {t('common.disclaimer')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md pt-gutter-xs border-t border-dark-outline">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-mono-sm text-primary uppercase">
              {t('about.teamCredit')}
            </span>
            <span className="font-label text-label-sm text-dark-muted">
              {t('common.lockBadge')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            <button
              type="button"
              onClick={() => onSelectTab('report')}
              className="group min-h-11 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft inline-flex items-center gap-1.5"
            >
              <span>{t('about.ctaReport')}</span>
              <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
                north_east
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('check')}
              className="min-h-11 px-4 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-label-md hover:border-primary"
            >
              {t('about.ctaCheck')}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              className="min-h-11 px-4 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-md hover:border-primary"
            >
              {t('about.ctaHome')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
