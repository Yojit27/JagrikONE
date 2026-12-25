import type { CommunityReport, ContactMethod, ScamCategory } from './supabaseSchema';
import { selectAuthorityRoute } from '../data/authorityRoutes';

export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function getWindowTimestamps(report: CommunityReport): {
  startMs: number;
  dispatchMs: number;
} {
  const fallbackStart = Number.isFinite(Date.parse(report.createdAt))
    ? Date.parse(report.createdAt)
    : Date.now();
  const startMs =
    report.windowStartedAt && Number.isFinite(Date.parse(report.windowStartedAt))
      ? Date.parse(report.windowStartedAt)
      : fallbackStart;
  const dispatchMs =
    report.dispatchAt && Number.isFinite(Date.parse(report.dispatchAt))
      ? Date.parse(report.dispatchAt)
      : startMs + TWENTY_FOUR_HOURS_MS;
  return { startMs, dispatchMs };
}

export function resolveDispatchStatus(
  report: CommunityReport,
  nowMs: number = Date.now()
): 'accumulating' | 'dispatched' {
  if (report.dispatchStatus === 'dispatched') return 'dispatched';
  const { dispatchMs } = getWindowTimestamps(report);
  return nowMs >= dispatchMs ? 'dispatched' : 'accumulating';
}

export function getAccumulatedCount(report: CommunityReport): number {
  return Math.max(1, report.accumulatedReports ?? report.independentReports ?? 1);
}

export function getElapsedProgressPct(
  report: CommunityReport,
  nowMs: number = Date.now()
): number {
  if (resolveDispatchStatus(report, nowMs) === 'dispatched') return 100;
  const { startMs, dispatchMs } = getWindowTimestamps(report);
  const span = Math.max(1, dispatchMs - startMs);
  const pct = ((nowMs - startMs) / span) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function formatCountdown(dispatchAtIso: string | undefined, nowMs: number = Date.now()): string {
  if (!dispatchAtIso || !Number.isFinite(Date.parse(dispatchAtIso))) return '24h 00m left';
  const remainingMs = Math.max(0, Date.parse(dispatchAtIso) - nowMs);
  if (remainingMs <= 0) return '00m left';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m left`;
  }
  const seconds = Math.floor((remainingMs % 60000) / 1000);
  return `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s left`;
}

export function formatDispatchedTimestamp(iso?: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'Completed';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function resolveShortAuthorityLabel(params: {
  category: ScamCategory;
  moneyLost: boolean;
  contactMethod: ContactMethod;
  description: string;
}): string {
  const route = selectAuthorityRoute(params);
  if (route.id === 'ncrp-1930-financial') return '1930 + NCRP';
  if (route.id === 'chakshu-dot') return 'Chakshu';
  if (route.id === 'trai-dnd') return 'TRAI';
  if (route.id === 'rbi-ombudsman') return 'RBI Ombudsman';
  if (route.id === 'sebi-ncrp') return params.moneyLost ? 'SEBI + NCRP' : 'SEBI';
  if (route.id === 'sanchar-saathi-sim') return 'Sanchar Saathi';
  return 'NCRP';
}

export function getTargetAuthority(report: CommunityReport): string {
  if (report.targetAuthority) return report.targetAuthority;
  if (report.routedAuthority) {
    const first = report.routedAuthority.split('(')[0].trim();
    if (first) return first;
  }
  const moneyLost =
    !report.lossRange.toLowerCase().startsWith('no loss') &&
    !report.lossRange.toLowerCase().includes('₹0');
  return resolveShortAuthorityLabel({
    category: report.scamType,
    moneyLost,
    contactMethod: report.contactMethod,
    description: report.redactedSummary || report.whatWasAsked,
  });
}

export function extractIdentifierCandidate(text: string): string | undefined {
  const urlMatch = text.match(/https?:\/\/[^\s]+|[a-z0-9-]+\.(xyz|top|vip|cc|click|link|online|site)(\/\S*)?/i);
  if (urlMatch) return urlMatch[0].toLowerCase().replace(/[.,;)]+$/, '');
  const phoneMatch = text.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/);
  if (phoneMatch) return phoneMatch[0].replace(/\s+/g, '');
  return undefined;
}

export function normalizeIdentifier(val?: string): string {
  if (!val) return '';
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Finds an active (< 24h) community bundle that matches either:
 * 1) The same normalized reported identifier (phone number / link), OR
 * 2) The same scam category in the same coarse area or pincode.
 */
export function findMatchingActiveBundle(
  reports: CommunityReport[],
  candidate: {
    scamType: ScamCategory;
    coarseArea: string;
    pincode: string;
    identifier?: string;
  },
  nowMs: number = Date.now()
): CommunityReport | undefined {
  const normCandId = normalizeIdentifier(candidate.identifier);
  const normCandArea = candidate.coarseArea.trim().toLowerCase();
  const normCandPin = candidate.pincode.trim();

  return reports.find((r) => {
    if (resolveDispatchStatus(r, nowMs) === 'dispatched') return false;
    const normRepId = normalizeIdentifier(r.reportedIdentifier || r.numberOrHandle);
    if (normCandId && normCandId.length >= 6 && normRepId && normRepId.includes(normCandId)) {
      return true;
    }
    const sameCategory = r.scamType === candidate.scamType;
    const samePin = Boolean(normCandPin && normCandPin !== '000000' && r.pincode === normCandPin);
    const sameArea = Boolean(
      normCandArea &&
        r.coarseArea.trim().toLowerCase() === normCandArea
    );
    return sameCategory && (samePin || sameArea);
  });
}
