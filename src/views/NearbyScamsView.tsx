import React, { useEffect, useMemo, useState } from 'react';
import type {
  CommunityReport,
  ContactMethod,
  DisputeRecord,
  ScamCategory,
  VerificationLevel,
} from '../lib/supabaseSchema';
import type { RadiusScope } from './ThreatMapView';
import { type DemoLocality, formatApproxDistance, haversineMeters } from '../lib/geo';
import {
  formatCountdown,
  formatDispatchedTimestamp,
  getAccumulatedCount,
  getElapsedProgressPct,
  getTargetAuthority,
  resolveDispatchStatus,
} from '../lib/dispatch';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from '../components/AutoTranslate';

interface NearbyScamsViewProps {
  reports: CommunityReport[];
  scope: RadiusScope;
  onScopeChange: (scope: RadiusScope) => void;
  centerLocality: DemoLocality;
  onCorroborate: (reportId: string) => void;
  onSubmitDispute: (dispute: Omit<DisputeRecord, 'id' | 'submittedAt'>) => void;
  onOpenEmergency: () => void;
  onReportSimilar: (cat: ScamCategory, method: ContactMethod) => void;
  onOpenThreatMap: () => void;
  onRefresh?: () => Promise<void> | void;
}

const RADIUS_METERS = 500;

export function NearbyScamsView({
  reports,
  scope,
  onScopeChange,
  centerLocality,
  onCorroborate,
  onSubmitDispute,
  onOpenEmergency,
  onReportSimilar,
  onOpenThreatMap,
  onRefresh,
}: NearbyScamsViewProps) {
  const { t } = useLanguage();
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [verifyFilter, setVerifyFilter] = useState<string>('ALL');
  const [areaQuery, setAreaQuery] = useState('');
  const [disputeTarget, setDisputeTarget] = useState<CommunityReport | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeContact, setDisputeContact] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [whyOpen, setWhyOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('jagrikone_why_near_me_open');
      if (saved !== null) return saved === 'true';
      return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
    } catch {
      return false;
    }
  });

  const toggleWhy = () => {
    setWhyOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('jagrikone_why_near_me_open', String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const reportsWithDistance = useMemo(() => {
    return reports.map((r) => ({
      ...r,
      distanceMeters:
        typeof r.lat === 'number' && typeof r.lng === 'number'
          ? haversineMeters(centerLocality.lat, centerLocality.lng, r.lat, r.lng)
          : undefined,
    }));
  }, [reports, centerLocality]);

  const within500Count = useMemo(
    () =>
      reportsWithDistance.filter(
        (r) => typeof r.distanceMeters === 'number' && r.distanceMeters <= RADIUS_METERS
      ).length,
    [reportsWithDistance]
  );

  const filtered = reportsWithDistance.filter((r) => {
    if (
      scope === '500m' &&
      !(typeof r.distanceMeters === 'number' && r.distanceMeters <= RADIUS_METERS)
    ) {
      return false;
    }
    if (catFilter !== 'ALL' && r.scamType !== catFilter) return false;
    if (methodFilter !== 'ALL' && r.contactMethod !== methodFilter) return false;
    if (verifyFilter !== 'ALL' && r.verification !== verifyFilter) return false;
    if (
      areaQuery.trim() &&
      !`${r.coarseArea} ${r.pincode}`.toLowerCase().includes(areaQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const verificationStyle = (level: VerificationLevel) => {
    if (level === 'Officially confirmed incident') {
      return 'bg-primary text-on-primary';
    }
    if (level === 'Dispatched to authority') {
      return 'bg-safe text-on-safe';
    }
    if (level === 'Accumulating 24h bundle') {
      return 'bg-dark-elevated border border-primary/50 text-primary';
    }
    return 'bg-dark-elevated border border-dark-outline text-dark-muted';
  };

  const handleDisputeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget || !disputeReason.trim()) return;
    onSubmitDispute({
      reportId: disputeTarget.id,
      identifier: disputeTarget.numberOrHandle || disputeTarget.scamType,
      reason: disputeReason.trim(),
      contact: disputeContact.trim() || 'Not provided',
    });
    setDisputeTarget(null);
    setDisputeReason('');
    setDisputeContact('');
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Compact Collapsible "Why Near Me?" Strip */}
      <section
        aria-label={t('nearby.whyTitle')}
        className="w-full bg-dark-card border border-dark-outline px-3.5 sm:px-8 py-2.5 sm:py-4 flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
            <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase shrink-0">
              {t('nearby.whyTitle')}
            </span>
            {whyOpen && (
              <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.4] md:leading-[1.55] text-dark-on-card min-w-0">
                {t('nearby.whySummary')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={toggleWhy}
            aria-expanded={whyOpen}
            className="inline-flex items-center gap-1 font-mono text-[10px] md:text-[11.5px] text-primary hover:underline shrink-0 whitespace-nowrap"
          >
            <span>{whyOpen ? t('nearby.whyHide') : t('nearby.whyTitle')}</span>
            <span className="material-symbols-outlined text-[16px] sm:text-title-md" aria-hidden="true">
              {whyOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>

        {whyOpen && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 sm:gap-3 pt-1">
            {[
              [t('nearby.why1Title'), t('nearby.why1Body'), 'warning'],
              [t('nearby.why2Title'), t('nearby.why2Body'), 'inventory_2'],
              [t('nearby.why3Title'), t('nearby.why3Body'), 'shield_lock'],
            ].map(([title, body, icon]) => (
              <div
                key={title}
                className="flex items-start gap-2 px-2.5 py-2 sm:px-3 rounded-sm bg-dark-surface border border-dark-outline min-w-0"
              >
                <span
                  className="material-symbols-outlined text-[16px] sm:text-title-md text-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  {icon}
                </span>
                <p className="font-label text-[11px] sm:text-label-sm text-dark-muted leading-[1.35] min-w-0">
                  <strong className="text-dark-on-surface font-semibold">{title}</strong> — {body}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Header */}
      <section className="px-3.5 py-3 sm:p-6 md:p-8 lg:p-10 flex flex-col gap-2 sm:gap-3 md:gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('nearby.eyebrow')}
          </span>
          <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted">
            Showing approximate area clusters (no exact addresses).
          </span>
        </div>
        <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface">
          {t('nearby.title')}
        </h1>
        <p className="font-body text-[12px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.4] md:leading-[1.55] text-dark-muted max-w-3xl line-clamp-2 sm:line-clamp-none">
          Every report appears <strong className="text-dark-on-surface">immediately from report #1</strong> as Anonymous Citizen inside a <strong className="text-primary">24-hour accumulation bundle</strong>. Matching reports merge into the active window before routing to the matched authority (Chakshu, NCRP, TRAI, RBI, SEBI, or Sanchar Saathi). Victims who already lost money are always prompted to dial 1930 immediately.
        </p>

        {/* Synced Architectural Scope Pill Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 md:gap-4 pt-gutter-xs">
          <div
            role="group"
            aria-label="Nearby scams radius scope"
            className="inline-flex items-center rounded-full bg-dark-card border border-dark-outline p-1 w-fit"
          >
            <button
              type="button"
              onClick={() => onScopeChange('500m')}
              className={`px-3 md:px-5 py-1 sm:py-1.5 rounded-full font-label text-[12px] sm:text-label-md transition-all duration-200 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 ${
                scope === '500m'
                  ? 'bg-primary text-on-primary border border-primary font-semibold'
                  : 'bg-transparent text-dark-muted hover:text-dark-on-surface border border-transparent'
              }`}
            >
              <span>{t('nearby.within500')}</span>
              <span
                className={`font-mono text-[10px] md:text-[11.5px] px-1.5 py-0.5 rounded-full tabular-nums ${
                  scope === '500m'
                    ? 'bg-dark-surface/20 text-on-primary'
                    : 'bg-dark-elevated text-primary'
                }`}
              >
                {within500Count}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onScopeChange('all')}
              className={`px-3 md:px-5 py-1 sm:py-1.5 rounded-full font-label text-[12px] sm:text-label-md transition-all duration-200 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 ${
                scope === 'all'
                  ? 'bg-primary text-on-primary border border-primary font-semibold'
                  : 'bg-transparent text-dark-muted hover:text-dark-on-surface border border-transparent'
              }`}
            >
              <span>{t('nearby.allCases')}</span>
              <span
                className={`font-mono text-[10px] md:text-[11.5px] px-1.5 py-0.5 rounded-full tabular-nums ${
                  scope === 'all'
                    ? 'bg-dark-surface/20 text-on-primary'
                    : 'bg-dark-elevated text-dark-on-elevated'
                }`}
              >
                {reports.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            {onRefresh && (
              <button
                type="button"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  try {
                    await onRefresh();
                    setNowMs(Date.now());
                  } finally {
                    setRefreshing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-card border border-dark-outline text-dark-on-card hover:border-primary hover:text-primary font-mono text-[11px] transition-colors disabled:opacity-60 whitespace-nowrap"
                aria-label="Refresh reports"
              >
                <span
                  className={`material-symbols-outlined text-[15px] ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                >
                  refresh
                </span>
                <span>Refresh</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenThreatMap}
              className="group inline-flex items-center gap-1.5 font-mono text-mono-sm text-primary hover:underline"
            >
              <span>{t('nearby.openOnMap')} ({scope === '500m' ? '500m' : t('common.all')})</span>
              <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
                map
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="p-3 sm:p-gutter-md lg:p-gutter-lg bg-dark-card grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-gutter-sm">
        <select
          aria-label="Filter by scam type"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[12px] sm:text-base md:text-body-md"
        >
          <option value="ALL">{t('nearby.allTypes')}</option>
          <option value="Fake electricity-bill SMS">Fake electricity-bill SMS</option>
          <option value="Fake bank KYC">Fake bank KYC</option>
          <option value="Digital arrest">Digital arrest</option>
          <option value="QR-code payment tricks">QR-code payment tricks</option>
          <option value="Task & job scams">Task &amp; job scams</option>
          <option value="Fake customer-care numbers">Fake customer-care numbers</option>
          <option value="Investment schemes">Investment schemes</option>
        </select>

        <select
          aria-label="Filter by contact method"
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[12px] sm:text-base md:text-body-md"
        >
          <option value="ALL">{t('nearby.allMethods')}</option>
          <option value="SMS">SMS</option>
          <option value="Phone call">Phone call</option>
          <option value="WhatsApp">WhatsApp</option>
          <option value="Website / QR">Website / QR</option>
        </select>

        <select
          aria-label="Filter by verification level"
          value={verifyFilter}
          onChange={(e) => setVerifyFilter(e.target.value)}
          className="min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[12px] sm:text-base md:text-body-md"
        >
          <option value="ALL">{t('nearby.allStatuses')}</option>
          <option value="Accumulating 24h bundle">Accumulating 24h bundle</option>
          <option value="Dispatched to authority">Dispatched to authority</option>
          <option value="Officially confirmed incident">Officially confirmed incident</option>
        </select>

        <input
          type="search"
          value={areaQuery}
          onChange={(e) => setAreaQuery(e.target.value)}
          placeholder={t('nearby.searchArea')}
          aria-label={t('nearby.searchArea')}
          className="min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-[12px] sm:text-base md:text-body-md focus:border-primary focus:outline-none"
        />
      </section>

      {/* Cards */}
      <section className="p-3 sm:p-gutter-lg lg:p-gutter-xl grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-gutter-md bg-dark-surface">
        {filtered.length === 0 ? (
          <div className="md:col-span-2 p-gutter-xl rounded-sm bg-dark-card border border-dark-outline flex flex-col items-center gap-gutter-md text-center">
            <p className="font-headline text-headline-md text-dark-on-card">
              {scope === '500m'
                ? t('nearby.empty500')
                : 'No regional reports match your current filters.'}
            </p>
            {scope === '500m' && (
              <button
                type="button"
                onClick={() => onScopeChange('all')}
                className="min-h-11 px-5 py-2.5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
              >
                {t('nearby.showAll')} ({reports.length})
              </button>
            )}
          </div>
        ) : (
          filtered.map((rep) => {
            const ds = resolveDispatchStatus(rep, nowMs);
            const authLabel = getTargetAuthority(rep);
            const accCount = getAccumulatedCount(rep);
            const pct = getElapsedProgressPct(rep, nowMs);
            const countdown = formatCountdown(rep.dispatchAt, nowMs);
            const evCount = rep.evidenceCount ?? 0;
            return (
              <article
                key={rep.id}
                className="p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex flex-col justify-between gap-2.5 sm:gap-3 md:gap-4 lg:gap-5"
              >
                <div className="flex flex-col gap-1.5 sm:gap-gutter-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    {ds === 'dispatched' ? (
                      <span className="px-2 py-0.5 sm:px-2.5 rounded-sm font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] bg-safe text-on-safe uppercase">
                        {t('home.sentTo')} {authLabel}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 sm:px-2.5 rounded-sm font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] bg-primary/15 border border-primary/50 text-primary tabular-nums uppercase">
                        {t('home.accumulating')} · {countdown}
                      </span>
                    )}
                    <span className="font-mono text-[10px] md:text-[11.5px] text-primary tabular-nums">
                      {accCount} {accCount === 1 ? 'report' : 'reports'} bundled → {authLabel}
                    </span>
                  </div>

                  {/* 1px 24h elapsed progress bar */}
                  <div className="w-full h-[1px] bg-dark-outline overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-500 ${
                        ds === 'dispatched' ? 'bg-safe' : 'bg-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-card">
                    {rep.scamType}
                  </h2>

                  <div className="flex flex-wrap gap-x-2.5 sm:gap-x-3 gap-y-0.5 sm:gap-y-1 font-mono text-[10px] md:text-[11.5px] text-dark-muted">
                    <span>{rep.contactMethod}</span>
                    <span>·</span>
                    <span>
                      {rep.coarseArea} ({rep.pincode})
                    </span>
                    {typeof rep.distanceMeters === 'number' && (
                      <>
                        <span>·</span>
                        <span className="text-primary">
                          {formatApproxDistance(rep.distanceMeters)}
                        </span>
                      </>
                    )}
                    <span>·</span>
                    <span>Loss: {rep.lossRange}</span>
                    {evCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-primary/90">
                          Evidence attached ({evCount} · hidden for privacy)
                        </span>
                      </>
                    )}
                  </div>

                  <p className="font-body text-[12px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.4] md:leading-[1.55] text-dark-on-card/90 line-clamp-2 sm:line-clamp-none">
                    <span className="text-dark-muted">{t('home.whatWasAsked')}: </span>
                    <AutoTranslate text={rep.whatWasAsked} showToggle />
                  </p>

                  {/* Neutral 24h Dispatch / Identifier Info (no 3+ gate) */}
                  <div className="hidden sm:flex p-gutter-sm rounded-sm bg-dark-surface border border-dark-outline flex-col gap-0.5">
                    {ds === 'dispatched' ? (
                      <span className="font-mono text-mono-sm text-safe">
                        24h window closed · {accCount} accumulated {accCount === 1 ? 'report' : 'reports'} routed to {authLabel}
                        {rep.dispatchedAt ? ` (${formatDispatchedTimestamp(rep.dispatchedAt)})` : ''}
                      </span>
                    ) : (
                      <span className="font-mono text-mono-sm text-dark-muted">
                        Prototype simulation — live automated filing with official portals requires backend authority integrations.
                      </span>
                    )}
                    {(rep.numberOrHandle || rep.reportedIdentifier) && (
                      <span className="font-mono text-mono-sm text-dark-on-surface pt-0.5">
                        Identifier: {rep.numberOrHandle || rep.reportedIdentifier}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2 sm:pt-gutter-xs border-t border-dark-outline">
                  <button
                    type="button"
                    onClick={() => onCorroborate(rep.id)}
                    disabled={rep.userSupported}
                    className={`min-h-8 sm:min-h-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-sm font-label text-[11px] sm:text-label-sm border transition-colors ${
                      rep.userSupported
                        ? 'bg-safe-surface border-safe text-on-safe-surface cursor-default'
                        : 'bg-primary text-on-primary border-primary hover:bg-lime-soft'
                    }`}
                  >
                    {rep.userSupported ? t('home.addedToBundle') : t('home.thisHappened')}
                  </button>

                  <a
                    href="https://sancharsaathi.gov.in/sfc/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-8 sm:min-h-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-[11px] sm:text-label-sm inline-flex items-center hover:border-primary"
                  >
                    {t('home.reportOnChakshu')}
                  </a>

                  {!rep.lossRange.toLowerCase().startsWith('no loss') && (
                    <button
                      type="button"
                      onClick={onOpenEmergency}
                      className="min-h-8 sm:min-h-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-[11px] sm:text-label-sm"
                    >
                      {t('home.call1930')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onReportSimilar(rep.scamType, rep.contactMethod)}
                    className="min-h-8 sm:min-h-10 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-sm bg-dark-surface border border-dark-outline text-dark-muted font-label text-[11px] sm:text-label-sm hover:text-primary"
                  >
                    {t('nearby.prepareReport')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDisputeTarget(rep)}
                    className="ml-auto font-mono text-[10px] sm:text-mono-sm text-dark-muted hover:text-primary underline"
                  >
                    {t('home.disputeTakedown')}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Dispute / Takedown Modal */}
      {disputeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dispute or takedown request"
          onClick={() => setDisputeTarget(null)}
          className="fixed inset-0 z-50 bg-dark-surface/90 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleDisputeSubmit}
            onClick={(e) => e.stopPropagation()}
            className="modal-enter w-full max-w-md rounded-sm bg-dark-card border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-dark-on-card">
                {t('home.disputeTakedown')}
              </h2>
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                aria-label={t('common.close')}
                className="text-dark-muted hover:text-primary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>
            <p className="font-body text-body-md text-dark-muted">
              Contesting a listed pattern or spoofed number? Submit a review request. Crowd reports never auto-blacklist any number.
            </p>
            <div className="flex flex-col gap-1">
              <label htmlFor="disp-reason" className="font-label text-label-sm text-dark-on-card">
                {t('home.disputeTakedown')}
              </label>
              <textarea
                id="disp-reason"
                required
                rows={3}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder={t('home.disputeReasonPlaceholder')}
                className="p-3 rounded-sm bg-dark-surface border border-dark-outline text-dark-on-surface font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="disp-contact" className="font-label text-label-sm text-dark-on-card">
                {t('home.disputeContactPlaceholder')}
              </label>
              <input
                id="disp-contact"
                type="text"
                value={disputeContact}
                onChange={(e) => setDisputeContact(e.target.value)}
                className="min-h-10 px-3 rounded-sm bg-dark-surface border border-dark-outline text-dark-on-surface font-body text-body-md"
              />
            </div>
            <button
              type="submit"
              className="min-h-11 px-4 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
            >
              {t('home.submitDispute')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
