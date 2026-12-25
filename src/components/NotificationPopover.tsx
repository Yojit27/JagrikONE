import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CommunityReport, CyberCase, NavTab, Profile } from '../lib/supabaseSchema';
import { BADGE_DEFS } from '../data/seedData';
import { useLanguage } from '../i18n/LanguageContext';

const READ_NOTIFS_KEY = 'jagrikone_read_notifs_v1';

interface NotificationItem {
  id: string;
  kind: 'bundle' | 'nearby' | 'ladder' | 'badge';
  severity: 'critical' | 'accent' | 'safe';
  icon: string;
  title: string;
  detail: string;
  meta: string;
  targetTab: NavTab;
}

interface NotificationPopoverProps {
  profile: Profile;
  cases: CyberCase[];
  communityReports: CommunityReport[];
  onSelectTab: (tab: NavTab) => void;
}

function loadReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_NOTIFS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveReadIds(ids: Set<string>): void {
  try {
    localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify([...ids]));
  } catch {
    // ignore storage errors
  }
}

function formatBundleTimeLeft(dispatchAt: string): string {
  const diffMs = Date.parse(dispatchAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Dispatched';
  const totalMins = Math.max(1, Math.round(diffMs / 60000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
}

export function NotificationPopover({
  profile,
  cases,
  communityReports,
  onSelectTab,
}: NotificationPopoverProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(loadReadIds);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const items = useMemo<NotificationItem[]>(() => {
    const list: NotificationItem[] = [];

    // 1. Live 24h bundle updates & nearby corroborated alerts (respects localAlerts toggle)
    if (profile.notifications.localAlerts) {
      for (const r of communityReports) {
        const count = Math.max(1, r.accumulatedReports ?? r.independentReports ?? 1);
        if (r.dispatchStatus === 'dispatched') {
          list.push({
            id: `bundle-dispatched-${r.id}`,
            kind: 'bundle',
            severity: r.severity === 'CRITICAL' ? 'critical' : 'safe',
            icon: 'send',
            title: `24h bundle dispatched · ${r.scamType}`,
            detail: `${count} report${count === 1 ? '' : 's'} routed to ${r.targetAuthority || 'authority'} (${r.coarseArea}).`,
            meta: 'Dispatched',
            targetTab: 'nearby',
          });
        } else if (count >= 2) {
          const isCritical = r.severity === 'CRITICAL' || count >= 5;
          list.push({
            id: `bundle-active-${r.id}-${count}`,
            kind: r.userSupported || count >= 3 ? 'nearby' : 'bundle',
            severity: isCritical ? 'critical' : 'accent',
            icon: r.userSupported || count >= 3 ? 'campaign' : 'schedule',
            title:
              r.userSupported || count >= 3
                ? `Nearby alert corroborated · ${r.scamType}`
                : `24h bundle accumulating · ${r.scamType}`,
            detail: `${count} independent report${count === 1 ? '' : 's'} near ${r.coarseArea}.`,
            meta: formatBundleTimeLeft(r.dispatchAt),
            targetTab: 'nearby',
          });
        }
        if (list.length >= 4) break;
      }
    }

    // 2. Active case follow-up / ladder reminders (respects ladderReminders toggle)
    if (profile.notifications.ladderReminders) {
      for (const c of cases) {
        if (c.status === 'Resolved / Closed') continue;
        const isCritical = c.severity === 'CRITICAL' || c.moneyLost;
        const activeStage = c.stages.find((s) => s.status === 'active')?.stageNumber;
        list.push({
          id: `ladder-${c.id}-${c.status}`,
          kind: 'ladder',
          severity: isCritical ? 'critical' : 'accent',
          icon: 'checklist',
          title: `Follow-up reminder · ${c.title}`,
          detail: c.acknowledgementNumber
            ? `Ack #${c.acknowledgementNumber} · ${c.status}`
            : `Status: ${c.status}`,
          meta: activeStage ? `Stage ${activeStage}/6` : 'Open case',
          targetTab: 'cases',
        });
        if (list.filter((x) => x.kind === 'ladder').length >= 2) break;
      }
    }

    // 3. Unlocked Cyber Safety badges
    const unlockedBadges = BADGE_DEFS.filter(
      (b) => (profile.stats[b.statKey] ?? 0) >= b.target
    );
    for (const b of unlockedBadges.slice(-2).reverse()) {
      list.push({
        id: `badge-${b.code}`,
        kind: 'badge',
        severity: 'safe',
        icon: 'workspace_premium',
        title: `Badge unlocked · ${b.name}`,
        detail: b.description,
        meta: b.code,
        targetTab: 'profile',
      });
    }

    return list.slice(0, 7);
  }, [profile.notifications.localAlerts, profile.notifications.ladderReminders, profile.stats, communityReports, cases]);

  const unreadItems = useMemo(
    () => items.filter((item) => !readIds.has(item.id)),
    [items, readIds]
  );
  const unreadCount = unreadItems.length;
  const hasCriticalUnread = unreadItems.some((item) => item.severity === 'critical');

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const markRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadIds(next);
      return next;
    });
  };

  const handleMarkAllRead = () => {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const item of items) next.add(item.id);
      saveReadIds(next);
      return next;
    });
  };

  const handleItemClick = (item: NotificationItem) => {
    markRead(item.id);
    setOpen(false);
    onSelectTab(item.targetTab);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('prof.notifications')}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`relative inline-flex items-center justify-center w-8 h-8 md:w-9 md:h-9 rounded-full border transition-colors duration-200 active:scale-[0.96] ${
          open
            ? 'bg-dark-elevated border-primary text-primary'
            : 'bg-dark-card border-dark-outline text-dark-on-card hover:border-primary'
        }`}
      >
        <span className="material-symbols-outlined text-[18px] sm:text-title-md" aria-hidden="true">
          notifications
        </span>
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} unread`}
            className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full font-mono text-[9px] font-bold leading-none flex items-center justify-center border border-dark-surface tabular-nums ${
              hasCriticalUnread
                ? 'bg-danger text-on-danger'
                : 'bg-primary text-on-primary'
            }`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('prof.notifications')}
          className="modal-enter fixed left-3 right-3 top-[60px] max-h-[70dvh] sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-[340px] sm:max-h-[460px] z-50 rounded-sm bg-dark-card border border-dark-outline shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-dark-outline bg-dark-surface flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] uppercase tracking-wider text-primary truncate">
                {t('prof.notifications')}
              </span>
              {unreadCount > 0 && (
                <span className="font-mono text-[10px] text-dark-muted tabular-nums shrink-0">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="font-mono text-[11px] uppercase text-dark-muted hover:text-primary transition-colors whitespace-nowrap shrink-0"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Live Alert Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-dark-outline">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center flex flex-col items-center gap-1.5">
                <span
                  className="material-symbols-outlined text-headline-md text-dark-muted"
                  aria-hidden="true"
                >
                  notifications_off
                </span>
                <p className="font-label text-label-sm text-dark-muted">
                  All quiet — no active alerts right now.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const isUnread = !readIds.has(item.id);
                const accentClass =
                  item.severity === 'critical'
                    ? 'text-danger bg-danger-surface border-danger/50'
                    : item.severity === 'safe'
                    ? 'text-safe bg-safe-surface border-safe/50'
                    : 'text-primary bg-dark-elevated border-primary/45';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full px-3.5 py-3 text-left flex items-start gap-2.5 transition-colors hover:bg-dark-elevated/70 ${
                      isUnread ? 'bg-dark-surface/45' : 'bg-dark-card'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-sm border flex items-center justify-center shrink-0 mt-0.5 ${accentClass}`}
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {item.icon}
                      </span>
                    </span>

                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`font-label text-xs leading-snug ${
                            isUnread ? 'text-dark-on-card font-semibold' : 'text-dark-muted'
                          }`}
                        >
                          {item.title}
                        </span>
                        {isUnread && (
                          <span
                            aria-hidden="true"
                            className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${
                              item.severity === 'critical' ? 'bg-danger' : 'bg-primary'
                            }`}
                          />
                        )}
                      </div>
                      <p className="font-label text-[11px] text-dark-muted leading-snug line-clamp-2">
                        {item.detail}
                      </p>
                      <span className="font-mono text-[10px] text-primary/90 uppercase pt-0.5">
                        {item.meta}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3.5 py-2.5 border-t border-dark-outline bg-dark-surface flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-dark-muted truncate">
              {profile.notifications.quietHours ? 'Quiet hours on' : 'Local live feed'}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSelectTab('profile');
              }}
              className="font-mono text-[10px] uppercase text-primary hover:underline whitespace-nowrap shrink-0"
            >
              Notification settings →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
