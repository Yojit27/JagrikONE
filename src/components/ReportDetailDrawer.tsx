import React, { useEffect, useState } from 'react';
import type {
  CommunityReport,
  ContactMethod,
  CyberCase,
  DisputeRecord,
  ScamCategory,
  SeverityLevel,
  VerificationLevel,
} from '../lib/supabaseSchema';
import { AUTHORITY_ROUTES, selectAuthorityRoute } from '../data/authorityRoutes';
import { getLanguageLabel, redactPiiForCommunity } from '../services/ai';
import {
  formatCountdown,
  formatDispatchedTimestamp,
  getAccumulatedCount,
  getElapsedProgressPct,
  getTargetAuthority,
  resolveDispatchStatus,
} from '../lib/dispatch';
import { formatBytes } from '../lib/imageUtils';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from './AutoTranslate';

export type SelectedReportTarget =
  | { kind: 'community'; report: CommunityReport }
  | { kind: 'mine'; cyberCase: CyberCase };

interface ReportDetailDrawerProps {
  target: SelectedReportTarget | null;
  userAlias: string;
  userCoarseArea: string;
  userPincode: string;
  onClose: () => void;
  onCorroborate: (reportId: string) => void;
  onFastForwardDispatch?: (reportId: string) => void;
  onCheckSimilar: () => void;
  onReportSimilar: (category: ScamCategory, contactMethod: ContactMethod) => void;
  onOpenEmergency: (affectedBank?: string) => void;
  onOpenMyCases: () => void;
  onSubmitDispute: (dispute: Omit<DisputeRecord, 'id' | 'submittedAt'>) => void;
}

export function isMoneyLostRange(lossRange: string): boolean {
  const lower = lossRange.trim().toLowerCase();
  if (!lower) return false;
  return !lower.startsWith('no loss') && !lower.startsWith('₹0') && !lower.includes('₹0');
}

function severityBadgeClass(sev: SeverityLevel) {
  if (sev === 'CRITICAL') return 'bg-danger text-on-danger';
  if (sev === 'HIGH') return 'bg-warn text-on-primary';
  if (sev === 'MEDIUM') return 'bg-primary text-on-primary';
  return 'bg-safe text-on-safe';
}

function verificationBadgeClass(level: VerificationLevel) {
  if (level === 'Officially confirmed incident') return 'bg-primary text-on-primary';
  if (level === 'Dispatched to authority') return 'bg-safe text-on-safe';
  if (level === 'Accumulating 24h bundle') return 'bg-dark-elevated border border-primary/50 text-primary';
  return 'bg-dark-elevated border border-dark-outline text-dark-muted';
}

function deriveCommunitySeverity(report: CommunityReport): {
  severity: SeverityLevel;
  reason: string;
} {
  if (report.severity && report.severityReason) {
    return { severity: report.severity, reason: report.severityReason };
  }
  const moneyLost = isMoneyLostRange(report.lossRange);
  const askedLower = report.whatWasAsked.toLowerCase();
  const askedAccess =
    /otp|pin|password|screen[- ]share|anydesk|teamviewer|apk|video call|deposit|transfer/.test(
      askedLower
    );

  if (moneyLost) {
    return {
      severity: 'CRITICAL',
      reason: `Financial impact reported (${report.lossRange}). Calling 1930 immediately offers the best chance to freeze disputed funds.`,
    };
  }
  if (askedAccess) {
    return {
      severity: 'HIGH',
      reason: 'OTP, PIN, payment approval, or remote-access/impersonation pressure was requested.',
    };
  }
  const count = getAccumulatedCount(report);
  if (count >= 2 || report.verification === 'Officially confirmed incident') {
    return {
      severity: 'MEDIUM',
      reason: `Active 24-hour bundle with ${count} accumulated reports matching this suspicious pattern.`,
    };
  }
  return {
    severity: 'LOW',
    reason: 'Suspicious attempt reported immediately with no confirmed financial loss or credential exposure.',
  };
}

export function ReportDetailDrawer({
  target,
  userAlias,
  userCoarseArea,
  userPincode,
  onClose,
  onCorroborate,
  onFastForwardDispatch,
  onCheckSimilar,
  onReportSimilar,
  onOpenEmergency,
  onOpenMyCases,
  onSubmitDispute,
}: ReportDetailDrawerProps) {
  const { t } = useLanguage();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeContact, setDisputeContact] = useState('');
  const [showOriginalSpoken, setShowOriginalSpoken] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ownerLightboxUrl, setOwnerLightboxUrl] = useState<{
    url: string;
    label: string;
    blurred: boolean;
  } | null>(null);

  useEffect(() => {
    setDisputeOpen(false);
    setDisputeReason('');
    setDisputeContact('');
    setShowOriginalSpoken(false);
    setOwnerLightboxUrl(null);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    setNowMs(Date.now());
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (ownerLightboxUrl) setOwnerLightboxUrl(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [target, onClose, ownerLightboxUrl]);

  if (!target) return null;

  const isCommunity = target.kind === 'community';
  const report = isCommunity ? target.report : null;
  const cyberCase = !isCommunity ? target.cyberCase : null;

  const category = report ? report.scamType : cyberCase!.category;
  const contactMethod = report ? report.contactMethod : cyberCase!.contactMethod;
  const lossRange = report ? report.lossRange : cyberCase!.lossRange;
  const moneyLost = isCommunity ? isMoneyLostRange(lossRange) : cyberCase!.moneyLost;

  const { severity, reason: severityReason } = report
    ? deriveCommunitySeverity(report)
    : { severity: cyberCase!.severity, reason: cyberCase!.severityReason };

  const route = cyberCase
    ? AUTHORITY_ROUTES.find((r) => r.id === cyberCase.recommendedRouteId) || AUTHORITY_ROUTES[0]
    : selectAuthorityRoute({
        category,
        moneyLost,
        contactMethod,
        description: report!.redactedSummary || report!.whatWasAsked,
      });

  const routedAuthorityLabel = report?.routedAuthority || route.primaryAuthority;

  const rawWhatHappened = report
    ? report.redactedSummary ||
      `Reported via ${report.contactMethod} in ${report.coarseArea} (${report.pincode}). ${report.whatWasAsked}.`
    : cyberCase!.summary;

  const whatHappenedText = redactPiiForCommunity(
    rawWhatHappened,
    isCommunity ? userAlias : undefined
  ).redacted;

  const whatWasAskedText = report
    ? redactPiiForCommunity(report.whatWasAsked, userAlias).redacted
    : cyberCase!.sharedCredentials
    ? 'OTP, PIN, password, or remote device access'
    : moneyLost
    ? 'Immediate payment / fund transfer'
    : 'Link click, verification reply, or urgent callback';

  const baseArea = report ? report.coarseArea : cyberCase?.coarseArea || userCoarseArea;
  const cityLabel = report ? report.city : cyberCase?.city;
  const coarseArea =
    cityLabel && !baseArea.toLowerCase().includes(cityLabel.toLowerCase())
      ? `${baseArea}, ${cityLabel}`
      : baseArea;
  const pincode = report ? report.pincode : cyberCase?.pincode || userPincode;
  const dateLabel = report
    ? `${report.createdAt} · 24h accumulation bundle`
    : `Filed ${cyberCase!.filedAt.slice(0, 10)}`;

  // 24h accumulation lifecycle values for community reports
  const dispatchStatus = report ? resolveDispatchStatus(report, nowMs) : 'accumulating';
  const targetAuthority = report ? getTargetAuthority(report) : routedAuthorityLabel;
  const accumulatedCount = report ? getAccumulatedCount(report) : 1;
  const elapsedPct = report ? getElapsedProgressPct(report, nowMs) : 0;
  const countdownText = report ? formatCountdown(report.dispatchAt, nowMs) : '';

  const communityEvidenceCount = report?.evidenceCount ?? 0;
  const blurredPreviews = report?.blurredEvidencePreviews ?? [];

  const handleDisputeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeReason.trim()) return;
    onSubmitDispute({
      reportId: report ? report.id : cyberCase!.id,
      identifier: report?.numberOrHandle || report?.reportedIdentifier || category,
      reason: disputeReason.trim(),
      contact: disputeContact.trim() || 'Not provided',
    });
    setDisputeOpen(false);
    setDisputeReason('');
    setDisputeContact('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report detail view"
      onClick={onClose}
      className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/85 flex justify-end"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="drawer-enter w-full sm:max-w-xl h-dvh bg-dark-card sm:border-l border-dark-outline flex flex-col overflow-hidden"
      >
        {/* Sticky Top Bar */}
        <div className="px-4 py-3 lg:px-gutter-lg border-b border-dark-outline bg-dark-surface flex items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden inline-flex items-center gap-1 pr-2 font-mono text-[12px] text-primary active:opacity-70"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_back
              </span>
              <span>Back</span>
            </button>
            {isCommunity ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-dark-elevated border border-primary/40 font-label text-[12px] text-dark-on-surface">
                  <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                    shield_lock
                  </span>
                  <span>{t('home.anonCitizen')}</span>
                </span>
                <span className="hidden sm:inline font-mono text-mono-sm text-dark-muted uppercase">
                  {t('home.identityHidden')}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-safe-surface border border-safe font-label text-[12px] text-on-safe-surface">
                <span className="material-symbols-outlined text-label-md text-safe" aria-hidden="true">
                  lock_person
                </span>
                <span>{t('home.youPrivate')}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close report details"
            className="w-10 h-10 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface hover:border-primary hover:text-primary inline-flex items-center justify-center shrink-0 active:scale-[0.95]"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-gutter-lg flex flex-col gap-4 sm:gap-gutter-md">
          {/* Header Badges + Title */}
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-sm bg-dark-elevated border border-dark-outline font-mono text-mono-sm text-primary">
                {category}
              </span>
              <span className="px-2.5 py-0.5 rounded-sm bg-dark-surface border border-dark-outline font-mono text-mono-sm text-dark-muted">
                {contactMethod}
              </span>
              {report && (
                <span
                  className={`px-2.5 py-0.5 rounded-sm font-mono text-mono-sm ${verificationBadgeClass(
                    dispatchStatus === 'dispatched' &&
                      report.verification !== 'Officially confirmed incident'
                      ? 'Dispatched to authority'
                      : report.verification
                  )}`}
                >
                  {dispatchStatus === 'dispatched' &&
                  report.verification !== 'Officially confirmed incident'
                    ? 'Dispatched to authority'
                    : report.verification}
                </span>
              )}
              {cyberCase && (
                <span className="px-2.5 py-0.5 rounded-full bg-dark-elevated border border-primary/40 font-mono text-mono-sm text-primary">
                  {cyberCase.status}
                </span>
              )}
            </div>

            <h2 className="font-headline text-headline-md text-dark-on-card mt-1">
              {report ? report.scamType : cyberCase!.title}
            </h2>
            <span className="font-mono text-mono-sm text-dark-muted">
              {dateLabel}
              {(report?.isIllustrative || cyberCase?.isIllustrativeDemo) &&
                ' · Illustrative demo'}
            </span>
          </div>

          {/* 24-Hour Accumulation & Directed Dispatch Card */}
          {report && (
            <div
              className={`p-gutter-md rounded-sm border flex flex-col gap-2.5 ${
                dispatchStatus === 'dispatched'
                  ? 'bg-safe-surface/50 border-safe'
                  : 'bg-dark-surface border-primary/45'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {dispatchStatus === 'dispatched' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-safe text-on-safe font-mono text-mono-sm uppercase">
                    <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                      send
                    </span>
                    <span>{t('home.sentTo')} {targetAuthority}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-primary/15 border border-primary/50 text-primary font-mono text-mono-sm tabular-nums uppercase">
                    <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                      schedule
                    </span>
                    <span>{t('home.accumulating')} · {countdownText}</span>
                  </span>
                )}

                {dispatchStatus === 'accumulating' && onFastForwardDispatch && (
                  <button
                    type="button"
                    onClick={() => onFastForwardDispatch(report.id)}
                    className="px-2 py-0.5 rounded-sm bg-dark-elevated border border-warn/60 font-mono text-[10px] text-warn hover:border-primary hover:text-primary uppercase"
                  >
                    {t('home.fastForward')}
                  </button>
                )}
              </div>

              {dispatchStatus === 'accumulating' ? (
                <>
                  <div className="flex items-center justify-between font-mono text-mono-sm text-dark-on-surface tabular-nums">
                    <span>
                      {accumulatedCount} {accumulatedCount === 1 ? 'report' : 'reports'} bundled →{' '}
                      <strong className="text-primary">{targetAuthority}</strong>
                    </span>
                    <span className="text-dark-muted">{elapsedPct}% elapsed</span>
                  </div>
                  <div className="w-full h-[2px] bg-dark-outline overflow-hidden">
                    <div
                      className="h-full bg-primary transition-[width] duration-500"
                      style={{ width: `${elapsedPct}%` }}
                    />
                  </div>
                  <p className="font-label text-label-sm text-dark-muted">
                    Visible immediately from report #1. Any matching report filed before the 24-hour window closes merges into this bundle without resetting the dispatch timer.
                  </p>
                </>
              ) : (
                <p className="font-body text-body-md text-on-safe-surface">
                  24h window closed · <strong>{accumulatedCount}</strong> accumulated{' '}
                  {accumulatedCount === 1 ? 'report' : 'reports'} routed to{' '}
                  <strong>{targetAuthority}</strong>
                  {report.dispatchedAt ? ` on ${formatDispatchedTimestamp(report.dispatchedAt)}` : ''}.
                </p>
              )}

              {moneyLost && (
                <div className="px-3 py-2 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-label-sm">
                  Critical exception: Because money was lost, victims are prompted to dial{' '}
                  <strong>1930 immediately</strong> — never wait 24 hours.
                </div>
              )}

              <p className="font-mono text-[11px] text-dark-muted border-t border-dark-outline/60 pt-2">
                {t('common.demoNotice')}
              </p>
            </div>
          )}

          {/* Structured Grid Details */}
          <div className="border border-dark-outline rounded-sm divide-y divide-dark-outline bg-dark-surface">
            {/* What happened (redacted) */}
            <div className="p-gutter-md flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-primary uppercase">
                  {t('home.whatHappened')}
                </span>
                {!isCommunity && cyberCase?.originalDescription && (
                  <button
                    type="button"
                    onClick={() => setShowOriginalSpoken((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-dark-elevated border border-primary/40 font-mono text-[10px] text-primary hover:border-primary"
                  >
                    <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                      translate
                    </span>
                    <span>
                      {showOriginalSpoken ? t('tr.viewTranslated') : t('tr.viewOriginal')}
                    </span>
                  </button>
                )}
              </div>
              <p className="font-body text-body-md text-dark-on-surface leading-relaxed">
                <AutoTranslate text={whatHappenedText} showToggle />
              </p>
              {!isCommunity && cyberCase?.originalDescription && showOriginalSpoken && (
                <div className="mt-1 p-2.5 rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-dark-muted uppercase">
                      {t('tr.originalTab')}
                    </span>
                    <span className="font-mono text-[10px] text-primary uppercase">
                      {getLanguageLabel(cyberCase.originalLanguage).native} (
                      {(cyberCase.originalLanguage || 'hi').toUpperCase()})
                    </span>
                  </div>
                  <p className="font-body text-body-md text-dark-on-card whitespace-pre-wrap break-words">
                    {cyberCase.originalDescription}
                  </p>
                </div>
              )}
            </div>

            {/* What was asked for */}
            <div className="p-gutter-md flex flex-col gap-1">
              <span className="font-mono text-mono-sm text-dark-muted uppercase">
                {t('home.whatWasAsked')}
              </span>
              <p className="font-body text-body-md text-dark-on-card">
                <AutoTranslate text={whatWasAskedText} showToggle />
              </p>
            </div>

            {/* Financial Impact + Area */}
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-dark-outline">
              <div className="p-gutter-md flex flex-col gap-1">
                <span className="font-mono text-mono-sm text-dark-muted uppercase">
                  {t('home.financialImpact')}
                </span>
                <span
                  className={`font-title text-title-md ${
                    moneyLost ? 'text-danger' : 'text-safe'
                  }`}
                >
                  {lossRange}
                </span>
                {!isCommunity && cyberCase?.affectedBank && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-dark-on-surface pt-1">
                    <span className="material-symbols-outlined text-[14px] text-danger shrink-0" aria-hidden="true">
                      account_balance
                    </span>
                    <span>
                      {t('bank.draftLabel')}: {cyberCase.affectedBank}
                    </span>
                  </span>
                )}
              </div>
              <div className="p-gutter-md flex flex-col gap-1">
                <span className="font-mono text-mono-sm text-dark-muted uppercase">
                  {t('home.approxArea')}
                </span>
                <span className="inline-flex items-center gap-1.5 font-title text-title-md text-dark-on-surface">
                  <span
                    className="material-symbols-outlined text-title-md text-primary shrink-0"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <span>
                    {coarseArea} ({pincode})
                  </span>
                </span>
                <span className="font-mono text-[11px] text-dark-muted">
                  Area/pincode only — never exact address
                </span>
              </div>
            </div>

            {/* Severity + Reason */}
            <div className="p-gutter-md flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-dark-muted uppercase">
                  {t('home.severityReason')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-sm font-mono text-mono-sm ${severityBadgeClass(
                    severity
                  )}`}
                >
                  {severity}
                </span>
              </div>
              <p className="font-body text-body-md text-dark-muted">
                <AutoTranslate text={severityReason} />
              </p>
            </div>

            {/* Routed Authority */}
            <div className="p-gutter-md flex flex-col gap-1">
              <span className="font-mono text-mono-sm text-dark-muted uppercase">
                {t('home.directedRoute')}
              </span>
              <span className="font-title text-title-md text-dark-on-surface">
                {routedAuthorityLabel}
              </span>
              <a
                href={route.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-mono-sm text-primary hover:underline w-fit mt-0.5"
              >
                <span>{route.portalLabel}</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            </div>

            {/* Neutral Reported Identifier (no 3+ gate) */}
            {report && (
              <div className="p-gutter-md flex flex-col gap-1 bg-dark-card/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm text-dark-muted uppercase">
                    {t('home.reportedId')}
                  </span>
                  <span className="font-mono text-mono-sm text-primary tabular-nums">
                    {accumulatedCount} {accumulatedCount === 1 ? 'report' : 'reports'} in 24h bundle
                  </span>
                </div>
                {report.numberOrHandle || report.reportedIdentifier ? (
                  <>
                    <span className="font-mono text-body-md text-dark-on-surface">
                      {report.numberOrHandle || report.reportedIdentifier}
                    </span>
                    <span className="font-label text-label-sm text-dark-muted">
                      Shown neutrally inside the 24h bundle. Caller IDs can be spoofed; JagrikONE never accuses or labels any individual.
                    </span>
                  </>
                ) : (
                  <span className="font-label text-label-sm text-dark-muted">
                    No phone number or link was included in this report summary.
                  </span>
                )}
              </div>
            )}

            {/* Evidence Privacy Section */}
            <div className="p-gutter-md flex flex-col gap-2">
              <span className="font-mono text-mono-sm text-dark-muted uppercase">
                {t('home.evidenceScreens')}
              </span>

              {isCommunity ? (
                communityEvidenceCount === 0 ? (
                  <span className="font-label text-label-sm text-dark-muted">
                    No screenshots attached to this community bundle.
                  </span>
                ) : (
                  <div className="flex flex-col gap-2">
                    <span className="inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-sm bg-dark-elevated border border-primary/40 font-mono text-[11px] text-primary">
                      <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                        visibility_off
                      </span>
                      <span>
                        Evidence attached ({communityEvidenceCount}{' '}
                        {communityEvidenceCount === 1 ? 'screenshot' : 'screenshots'} · hidden for privacy)
                      </span>
                    </span>

                    {/* Only rendered if the owner explicitly checked "Allow blurred preview" */}
                    {blurredPreviews.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {blurredPreviews.map((pv) => (
                          <div
                            key={pv.id}
                            className="relative h-24 rounded-sm overflow-hidden border border-dark-outline bg-dark-card"
                          >
                            <img
                              src={pv.dataUrl}
                              alt="Redacted blurred evidence preview"
                              className="w-full h-full object-cover blur-lg scale-110 pointer-events-none select-none"
                            />
                            <div className="absolute inset-0 bg-dark-surface/55 flex flex-col items-center justify-center p-1 text-center">
                              <span className="font-mono text-[9px] text-primary uppercase">
                                [REDACTED FOR PRIVACY]
                              </span>
                              <span className="font-mono text-[9px] text-dark-muted">
                                Blurred preview
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : cyberCase!.evidence.length === 0 ? (
                <span className="font-label text-label-sm text-dark-muted">
                  No screenshots attached yet. Open My Cases to upload evidence anytime.
                </span>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {cyberCase!.evidence.map((ev) => {
                    const blurred = Boolean(ev.blurSensitive ?? ev.redactedPreview);
                    return (
                      <div
                        key={ev.id}
                        className="rounded-sm border border-dark-outline bg-dark-card overflow-hidden flex flex-col"
                      >
                        {ev.dataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setOwnerLightboxUrl({
                                url: ev.dataUrl!,
                                label: ev.label,
                                blurred: false, // Owner always views crisp screenshot on click
                              })
                            }
                            className="relative h-24 bg-dark-surface overflow-hidden group text-left"
                          >
                            <img
                              src={ev.dataUrl}
                              alt={ev.label}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            {blurred && (
                              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-sm bg-dark-surface/85 border border-primary/50 font-mono text-[9px] text-primary">
                                BLURRED PUBLICLY
                              </span>
                            )}
                          </button>
                        ) : (
                          <div className="h-24 bg-dark-surface flex items-center justify-center font-mono text-[11px] text-dark-muted">
                            {ev.type.replace('_', ' ')}
                          </div>
                        )}
                        <div className="p-2 flex flex-col gap-0.5">
                          <span className="font-mono text-[11px] text-dark-on-card truncate">
                            {ev.label}
                          </span>
                          <span className="font-mono text-[10px] text-dark-muted">
                            {ev.uploadedAt}
                            {ev.sizeBytes ? ` · ${formatBytes(ev.sizeBytes)}` : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Inline Link to My Cases for Private Reports */}
          {cyberCase && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMyCases();
              }}
              className="group w-full min-h-12 px-4 py-3 rounded-sm bg-dark-elevated border border-primary/50 text-primary font-label text-label-md hover:border-primary flex items-center justify-between gap-2"
            >
              <span>Open full 6-stage escalation ladder &amp; evidence vault</span>
              <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
                north_east
              </span>
            </button>
          )}

          {/* Dispute / Request Takedown */}
          <div className="pt-gutter-sm border-t border-dark-outline flex flex-col gap-gutter-sm">
            {!disputeOpen ? (
              <button
                type="button"
                onClick={() => setDisputeOpen(true)}
                className="font-mono text-mono-sm text-dark-muted hover:text-primary underline w-fit"
              >
                {t('home.disputeTakedown')}
              </button>
            ) : (
              <form
                onSubmit={handleDisputeSubmit}
                className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-primary uppercase">
                    {t('home.disputeTakedown')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDisputeOpen(false)}
                    className="font-mono text-mono-sm text-dark-muted hover:text-primary"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
                <textarea
                  required
                  rows={2}
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder={t('home.disputeReasonPlaceholder')}
                  className="p-2.5 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface font-body text-base sm:text-body-md focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={disputeContact}
                  onChange={(e) => setDisputeContact(e.target.value)}
                  placeholder={t('home.disputeContactPlaceholder')}
                  className="min-h-11 px-3 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface font-body text-base sm:text-body-md focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-11 px-4 rounded-sm bg-primary text-on-primary font-label text-label-sm hover:bg-lime-soft active:scale-[0.98]"
                >
                  {t('home.submitDispute')}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Sticky Bottom Action Bar (mobile-first, crisp safe-area padding) */}
        <div className="shrink-0 border-t border-dark-outline bg-dark-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col gap-2">
          {report && (
            <button
              type="button"
              onClick={() => onCorroborate(report.id)}
              disabled={report.userSupported}
              className={`w-full min-h-11 px-4 rounded-sm font-label text-[14px] font-semibold border transition-colors active:scale-[0.98] ${
                report.userSupported
                  ? 'bg-safe-surface border-safe text-on-safe-surface cursor-default'
                  : 'bg-primary text-on-primary border-primary hover:bg-lime-soft'
              }`}
            >
              {report.userSupported
                ? t('home.addedToBundle')
                : t('home.thisHappened')}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onReportSimilar(category, contactMethod);
              }}
              className="min-h-11 px-3 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-[13px] hover:border-primary active:scale-[0.98] truncate"
            >
              {t('home.reportSimilar')}
            </button>

            <button
              type="button"
              onClick={() => onOpenEmergency(!isCommunity ? cyberCase?.affectedBank : undefined)}
              className="min-h-11 px-3 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-[13px] font-semibold hover:opacity-95 active:scale-[0.98] truncate"
            >
              {t('home.call1930')}
            </button>
          </div>
        </div>
      </aside>

      {/* Owner Full-Screen Screenshot Lightbox */}
      {ownerLightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            e.stopPropagation();
            setOwnerLightboxUrl(null);
          }}
          className="fixed inset-0 z-[60] bg-dark-surface/95 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-enter max-w-3xl w-full rounded-sm bg-dark-card border border-dark-outline overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 bg-dark-surface border-b border-dark-outline flex items-center justify-between">
              <span className="font-mono text-mono-sm text-dark-on-surface truncate">
                {ownerLightboxUrl.label}
              </span>
              <button
                type="button"
                onClick={() => setOwnerLightboxUrl(null)}
                className="w-8 h-8 rounded-sm bg-dark-card border border-dark-outline text-dark-on-surface inline-flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
              </button>
            </div>
            <div className="p-4 flex items-center justify-center max-h-[80dvh] overflow-auto">
              <img
                src={ownerLightboxUrl.url}
                alt={ownerLightboxUrl.label}
                className="max-h-[72dvh] w-auto object-contain rounded-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
