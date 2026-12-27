import React, { useState } from 'react';
import type { Profile } from '../lib/supabaseSchema';
import { BADGE_DEFS, LEVELS, getLevelForPoints } from '../data/seedData';
import { LANGUAGES } from '../data/i18n';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from '../components/AutoTranslate';
import type { TranslationKey } from '../i18n/locales/en';
import type { AdapterAuthUser } from '../services/dataAdapter';

interface ProfileViewProps {
  profile: Profile;
  dataMode?: 'supabase' | 'demo';
  isSupabaseConfigured?: boolean;
  authUser?: AdapterAuthUser | null;
  onSignInEmailOtp?: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onSignInGoogle?: () => Promise<{ ok: boolean; error?: string }>;
  onSignOut?: () => Promise<void>;
  onOpenAuthScreen?: () => void;
  theme?: 'dark' | 'light';
  onSetTheme?: (next: 'dark' | 'light') => void;
  onUpdateProfile: (patch: Partial<Profile>) => void;
  onOpenLanguage: () => void;
  onOpenPermissions?: () => void;
  showToast: (msg: string) => void;
}

export function ProfileView({
  profile,
  dataMode = 'demo',
  isSupabaseConfigured = false,
  authUser = null,
  onSignInEmailOtp,
  onSignInGoogle,
  onSignOut,
  onOpenAuthScreen,
  theme = 'dark',
  onSetTheme,
  onUpdateProfile,
  onOpenLanguage,
  onOpenPermissions,
  showToast,
}: ProfileViewProps) {
  const { t } = useLanguage();
  const levelKey = (lvl: number): TranslationKey => {
    const map: Record<number, TranslationKey> = {
      1: 'prof.lvl1',
      2: 'prof.lvl2',
      3: 'prof.lvl3',
      4: 'prof.lvl4',
      5: 'prof.lvl5',
    };
    return map[lvl] || 'prof.lvl1';
  };
  const badgeKey = (code: string): TranslationKey | null => {
    const map: Record<string, TranslationKey> = {
      FA: 'badge.FA',
      SE: 'badge.SE',
      FR: 'badge.FR',
      EK: 'badge.EK',
      PS: 'badge.PS',
      NV: 'badge.NV',
      FT: 'badge.FT',
      AA: 'badge.AA',
      SS: 'badge.SS',
      FP: 'badge.FP',
      CG: 'badge.CG',
    };
    return map[code] || null;
  };
  const [authEmail, setAuthEmail] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [hoveredBadge, setHoveredBadge] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'badges' | 'account' | 'display' | 'alerts'>('badges');
  const [selectedBadgeCode, setSelectedBadgeCode] = useState<string | null>(null);

  const currentLevel = getLevelForPoints(profile.points);
  const unlockedCount = BADGE_DEFS.filter(
    (b) => (profile.stats[b.statKey] ?? 0) >= b.target
  ).length;

  const progressPct = currentLevel.nextPoints
    ? Math.min(
        100,
        Math.round(
          ((profile.points - currentLevel.minPoints) /
            (currentLevel.nextPoints - currentLevel.minPoints)) *
            100
        )
      )
    : 100;

  const nextLevel = LEVELS.find((l) => l.level === currentLevel.level + 1);
  const currentLang = LANGUAGES.find((l) => l.code === profile.languageCode) || LANGUAGES[0];

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Citizen Sentinel Status Hero Card */}
      <section className="px-3.5 py-3 sm:px-6 sm:py-5 md:px-8 md:py-7 lg:px-10 lg:py-8 bg-dark-card flex flex-col gap-3 sm:gap-gutter-lg">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 sm:gap-gutter-lg">
          <div className="flex flex-col gap-1 sm:gap-gutter-xs">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
                {t('prof.eyebrow')}
              </span>
              <span className="text-dark-muted">·</span>
              <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted">
                {profile.coarseArea} (area level only)
              </span>
            </div>
            <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-card">
              {t(levelKey(currentLevel.level))} (L{currentLevel.level})
            </h1>
            <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
              Greeting pill name: <strong className="text-primary">{profile.alias || t('common.citizen')}</strong> · Private by default (opt-in only for public display)
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4 shrink-0">
            <div className="p-2.5 sm:p-gutter-md rounded-sm bg-dark-elevated border border-dark-outline text-center min-w-0 sm:min-w-[130px]">
              <div className="font-mono text-[20px] sm:text-headline-lg font-semibold text-primary tabular-nums leading-tight">
                {profile.points}
              </div>
              <div className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-dark-muted uppercase">
                {t('prof.points')}
              </div>
            </div>
            <div className="p-2.5 sm:p-gutter-md rounded-sm bg-dark-elevated border border-dark-outline text-center min-w-0 sm:min-w-[130px]">
              <div className="font-mono text-[20px] sm:text-headline-lg font-semibold text-safe tabular-nums leading-tight">
                {unlockedCount} / {BADGE_DEFS.length}
              </div>
              <div className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-dark-muted uppercase">
                {t('prof.badgesEarned')}
              </div>
            </div>
          </div>
        </div>

        {/* Level Progression Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between font-mono text-mono-sm">
            <span className="text-dark-on-card">
              {nextLevel
                ? `${t(levelKey(nextLevel.level))} (${nextLevel.minPoints} pts)`
                : t('prof.lvl5')}
            </span>
            <span className="text-primary tabular-nums">{progressPct}%</span>
          </div>
          <div className="w-full h-2 rounded-sm bg-dark-surface border border-dark-outline overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 pt-1 font-mono text-[10px] text-dark-muted">
            {LEVELS.map((l) => (
              <span
                key={l.level}
                className={l.level <= currentLevel.level ? 'text-primary' : ''}
              >
                L{l.level} {t(levelKey(l.level))} ({l.minPoints})
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Mobile-only 1-row sub-tab bar */}
      <div className="md:hidden sticky top-[52px] sm:top-14 z-20 px-3 py-2 bg-dark-card/95 backdrop-blur border-b border-dark-outline">
        <div
          role="tablist"
          aria-label="Profile sections"
          className="grid grid-cols-4 gap-1 p-1 rounded-full bg-dark-surface border border-dark-outline"
        >
          {(
            [
              ['badges', 'Badges'],
              ['account', 'Account'],
              ['display', 'Display'],
              ['alerts', 'Alerts'],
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
                className={`h-8 px-1 rounded-full font-mono text-[11px] font-medium transition-colors truncate ${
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

      {/* All 11 Cyber Safety Badges Grid */}
      <section
        className={`${
          mobileTab === 'badges' ? 'flex' : 'hidden md:flex'
        } px-3.5 py-3 sm:px-6 sm:py-5 md:px-8 md:py-7 lg:px-10 lg:py-8 flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-surface">
            {t('prof.badgesTitle')} ({BADGE_DEFS.length})
          </h2>
          <span className="font-mono text-[10px] md:text-[11.5px] text-dark-muted">
            <span className="md:hidden">Tap any badge for details</span>
            <span className="hidden md:inline">Illustrative starting state · Live-updating</span>
          </span>
        </div>

        <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 md:gap-4">
          {BADGE_DEFS.map((b) => {
            const val = profile.stats[b.statKey] ?? 0;
            const unlocked = val >= b.target;
            const pct = Math.min(100, Math.round((val / b.target) * 100));
            const isSpecial = Boolean(b.special);
            const isSelected = selectedBadgeCode === b.code;
            return (
              <button
                type="button"
                key={b.code}
                onMouseEnter={() => setHoveredBadge(b.code)}
                onMouseLeave={() => setHoveredBadge(null)}
                onClick={() => setSelectedBadgeCode(isSelected ? null : b.code)}
                title={b.description}
                className={`relative p-2 sm:p-gutter-md rounded-sm border flex flex-col justify-between gap-1.5 sm:gap-2 text-left transition-colors min-w-0 ${
                  isSelected
                    ? 'ring-1 ring-primary'
                    : ''
                } ${
                  unlocked && isSpecial
                    ? 'bg-safe-surface border-2 border-[#E0FF91] text-on-safe-surface shadow-[0_0_0_1px_rgba(224,255,145,0.28)]'
                    : unlocked
                    ? 'bg-safe-surface border-safe text-on-safe-surface'
                    : isSpecial
                    ? 'bg-dark-card border-primary/45 text-dark-on-card'
                    : 'bg-dark-card border-dark-outline text-dark-on-card'
                }`}
              >
                <div className="w-full flex items-center justify-between gap-1 min-w-0">
                  <span
                    className={`w-6 h-6 sm:w-9 sm:h-9 shrink-0 rounded-sm font-mono text-[9.5px] sm:text-[10px] md:text-[11.5px] flex items-center justify-center ${
                      unlocked
                        ? 'bg-primary text-on-primary'
                        : isSpecial
                        ? 'bg-dark-elevated text-primary border border-primary/45'
                        : 'bg-dark-elevated text-dark-muted border border-dark-outline'
                    }`}
                  >
                    {b.code}
                  </span>
                  <span
                    className={`sm:hidden w-2 h-2 rounded-full shrink-0 ${
                      unlocked ? 'bg-safe' : isSpecial ? 'bg-primary' : 'bg-dark-outline'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`hidden sm:inline px-1.5 py-0.5 shrink-0 rounded-sm font-mono text-[9.5px] sm:text-[10px] uppercase whitespace-nowrap ${
                      unlocked
                        ? isSpecial
                          ? 'bg-primary text-on-primary'
                          : 'bg-safe text-on-safe'
                        : isSpecial
                        ? 'bg-primary/15 text-primary'
                        : 'bg-dark-elevated text-dark-muted'
                    }`}
                  >
                    {unlocked ? t('prof.unlocked') : isSpecial ? t('prof.special') : t('prof.locked')}
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="font-title text-[11px] sm:text-title-md leading-[1.25] font-semibold line-clamp-2">
                    {badgeKey(b.code) ? t(badgeKey(b.code)!) : b.name}
                  </div>
                  <div className="font-mono text-[9.5px] sm:text-[11px] opacity-80 tabular-nums mt-0.5">
                    {Math.min(val, b.target)} / {b.target}
                  </div>
                </div>

                <div className="w-full h-1 bg-dark-surface rounded-sm overflow-hidden">
                  <div
                    className={`h-full ${unlocked ? 'bg-primary' : 'bg-dark-muted'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {hoveredBadge === b.code && (
                  <p className="hidden md:block font-label text-[11px] text-dark-on-surface bg-dark-surface border border-primary/50 rounded-sm p-1.5">
                    <AutoTranslate text={b.description} />
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile tap-to-inspect badge description banner */}
        {selectedBadgeCode && (() => {
          const picked = BADGE_DEFS.find((b) => b.code === selectedBadgeCode);
          if (!picked) return null;
          const val = profile.stats[picked.statKey] ?? 0;
          const unlocked = val >= picked.target;
          return (
            <div className="md:hidden p-2.5 rounded-sm bg-dark-card border border-primary/60 flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] text-primary font-semibold">
                    {picked.code}
                  </span>
                  <span className="font-title text-[12.5px] font-semibold text-dark-on-card">
                    {badgeKey(picked.code) ? t(badgeKey(picked.code)!) : picked.name}
                  </span>
                  <span className="font-mono text-[9.5px] uppercase text-dark-muted">
                    · {unlocked ? t('prof.unlocked') : picked.special ? t('prof.special') : t('prof.locked')}
                  </span>
                </div>
                <p className="font-label text-[11.5px] text-dark-muted leading-snug">
                  <AutoTranslate text={picked.description} />
                </p>
              </div>
              <button
                type="button"
                aria-label="Close badge details"
                onClick={() => setSelectedBadgeCode(null)}
                className="p-1 text-dark-muted hover:text-primary shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
          );
        })()}

        {/* Anti-Gaming & Integrity Notice */}
        <div className="p-2.5 sm:p-gutter-md rounded-sm bg-dark-card border border-dark-outline font-label text-[11.5px] sm:text-label-sm text-dark-muted">
          {t('prof.antiGaming')}
        </div>
      </section>

      {/* Settings Grid */}
      <div
        className={`${
          mobileTab === 'badges' ? 'hidden md:grid' : 'grid'
        } grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline`}
      >
        {/* Account + Language & Accessibility */}
        <section
          className={`${
            mobileTab === 'account' || mobileTab === 'display' ? 'flex' : 'hidden md:flex'
          } p-3.5 sm:p-gutter-lg lg:p-gutter-xl flex-col gap-gutter-lg bg-dark-surface`}
        >
          <div
            className={`${
              mobileTab === 'account' ? 'flex' : 'hidden md:flex'
            } flex-col gap-gutter-sm`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-dark-on-surface">
                {t('prof.accountTitle')}
              </h2>
              <div className="flex items-center gap-2">
                {onOpenAuthScreen && (
                  <button
                    type="button"
                    onClick={onOpenAuthScreen}
                    className="font-mono text-[11px] text-primary underline underline-offset-4 hover:opacity-85 whitespace-nowrap"
                  >
                    {t('auth.switchAccountBtn')}
                  </button>
                )}
                <span
                  className={`px-2 py-0.5 rounded-sm font-mono text-[10px] uppercase border ${
                    dataMode === 'supabase'
                      ? 'bg-safe-surface border-safe/60 text-safe'
                      : 'bg-dark-elevated border-warn/60 text-warn'
                  }`}
                >
                  {dataMode === 'supabase' ? 'DATA: SUPABASE LIVE' : 'DATA: LOCAL DEMO MODE'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label htmlFor="prof-alias" className="font-label text-label-sm text-dark-muted">
                  {t('prof.aliasLabel')}
                </label>
                <input
                  id="prof-alias"
                  type="text"
                  value={profile.alias}
                  onChange={(e) => onUpdateProfile({ alias: e.target.value })}
                  className="min-h-10 px-3 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="prof-area" className="font-label text-label-sm text-dark-muted">
                  {t('prof.areaLabel')}
                </label>
                <input
                  id="prof-area"
                  type="text"
                  value={profile.coarseArea}
                  onChange={(e) => onUpdateProfile({ coarseArea: e.target.value })}
                  className="min-h-10 px-3 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            {isSupabaseConfigured ? (
              authUser ? (
                <div className="p-gutter-sm rounded-sm bg-safe-surface border border-safe/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="font-mono text-[10px] uppercase text-safe">
                      Signed in · {authUser.provider || 'email'}
                    </span>
                    <span className="font-label text-label-sm text-on-safe-surface">
                      {authUser.email || authUser.id}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSignOut?.()}
                    className="min-h-9 px-3 rounded-sm bg-dark-surface border border-dark-outline font-mono text-[11px] uppercase text-dark-on-surface hover:border-danger hover:text-danger"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 pt-1">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!authEmail.trim() || !onSignInEmailOtp) return;
                      setAuthBusy(true);
                      try {
                        const res = await onSignInEmailOtp(authEmail.trim());
                        if (res.ok) setAuthEmail('');
                      } finally {
                        setAuthBusy(false);
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@example.com (magic link / OTP)"
                      aria-label="Email for sign-in"
                      className="flex-1 min-h-10 px-3 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="min-h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-label-sm hover:bg-lime-soft disabled:opacity-60 whitespace-nowrap"
                    >
                      {authBusy ? 'Sending...' : 'Send magic link'}
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() => void onSignInGoogle?.()}
                    className="min-h-10 px-4 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-mono text-mono-sm uppercase hover:border-primary hover:text-primary w-fit"
                  >
                    Continue with Google
                  </button>
                </div>
              )
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  {(['phone_otp', 'email', 'google'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        onUpdateProfile({ authMethod: method });
                        showToast(`Demo sign-in stub switched to ${method.replace('_', ' ')}.`);
                      }}
                      className={`px-3 py-1.5 rounded-sm border font-mono text-mono-sm uppercase ${
                        profile.authMethod === method
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-dark-card border-dark-outline text-dark-muted hover:border-primary'
                      }`}
                    >
                      {method === 'phone_otp' ? 'Phone OTP' : method === 'email' ? 'Email' : 'Google'}
                    </button>
                  ))}
                </div>
                <p className="font-mono text-[10px] text-dark-muted">
                  Local demo profile active. Live Supabase Auth activates automatically once VITE_SUPABASE_URL &amp; VITE_SUPABASE_ANON_KEY are configured.
                </p>
              </div>
            )}
          </div>

          <div
            className={`${
              mobileTab === 'display' ? 'flex' : 'hidden md:flex'
            } flex-col gap-gutter-sm md:pt-gutter-md md:border-t md:border-dark-outline`}
          >
            <h2 className="font-title text-title-lg text-dark-on-surface">
              {t('prof.langAccess')}
            </h2>

            <button
              type="button"
              onClick={onOpenLanguage}
              className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex items-center justify-between hover:border-primary"
            >
              <span className="font-label text-label-md text-dark-on-card">
                {currentLang.nativeName} ({currentLang.englishName})
              </span>
              <span className="font-mono text-mono-sm text-primary">{t('prof.change')}</span>
            </button>

            {onSetTheme && (
              <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="font-title text-title-md text-dark-on-card">
                    {t('theme.label')}
                  </div>
                  <div className="font-label text-label-sm text-dark-muted">
                    {t('theme.toggleDesc')}
                  </div>
                </div>
                <div
                  role="group"
                  aria-label={t('theme.label')}
                  className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-sm border border-dark-outline overflow-hidden shrink-0"
                >
                  <button
                    type="button"
                    aria-pressed={theme === 'dark'}
                    onClick={() => onSetTheme('dark')}
                    className={`min-h-11 sm:h-9 px-3 font-mono text-[11px] uppercase flex items-center justify-center gap-1.5 transition-colors ${
                      theme === 'dark'
                        ? 'bg-primary text-on-primary font-semibold'
                        : 'bg-dark-surface text-dark-muted hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      dark_mode
                    </span>
                    <span>{t('theme.dark')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={theme === 'light'}
                    onClick={() => onSetTheme('light')}
                    className={`min-h-11 sm:h-9 px-3 font-mono text-[11px] uppercase flex items-center justify-center gap-1.5 border-l border-dark-outline transition-colors ${
                      theme === 'light'
                        ? 'bg-primary text-on-primary font-semibold'
                        : 'bg-dark-surface text-dark-muted hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      light_mode
                    </span>
                    <span>{t('theme.light')}</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => onUpdateProfile({ seniorMode: !profile.seniorMode })}
              className={`p-gutter-md rounded-sm border flex items-center justify-between text-left transition-colors ${
                profile.seniorMode
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-dark-card border-dark-outline text-dark-on-card hover:border-primary'
              }`}
            >
              <div>
                <div className="font-title text-title-md">{t('prof.seniorMode')}</div>
                <div className={`font-label text-label-sm ${profile.seniorMode ? 'text-on-primary/80' : 'text-dark-muted'}`}>
                  {t('prof.seniorDesc')}
                </div>
              </div>
              <span className="font-mono text-mono-sm uppercase shrink-0 ml-3">
                {profile.seniorMode ? t('common.on') : t('common.off')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateProfile({ voiceInputEnabled: !profile.voiceInputEnabled })}
              className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex items-center justify-between text-left hover:border-primary"
            >
              <span className="font-label text-label-md text-dark-on-card">
                {t('prof.voiceToggle')}
              </span>
              <span className="font-mono text-mono-sm text-primary">
                {profile.voiceInputEnabled ? t('common.on') : t('common.off')}
              </span>
            </button>

            {onOpenPermissions && (
              <button
                type="button"
                onClick={onOpenPermissions}
                className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex items-center justify-between text-left hover:border-primary transition-colors"
              >
                <span className="flex items-center gap-2 font-label text-label-md text-dark-on-card">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                    shield_lock
                  </span>
                  <span>{t('perm.profileBtn')}</span>
                </span>
                <span className="font-mono text-mono-sm text-primary">{t('perm.manage')}</span>
              </button>
            )}
          </div>

        </section>

        {/* Notifications */}
        <section
          className={`${
            mobileTab === 'alerts' ? 'flex' : 'hidden md:flex'
          } p-3.5 sm:p-gutter-lg lg:p-gutter-xl flex-col gap-gutter-sm bg-dark-card`}
        >
          <h2 className="font-title text-title-lg text-dark-on-card">{t('prof.notifications')}</h2>
          <p className="font-label text-label-sm text-dark-muted">
            {t('prof.notifNote')}
          </p>
          {(
            [
              ['localAlerts', t('prof.localAlerts')],
              ['ladderReminders', t('prof.ladderReminders')],
              ['quietHours', t('prof.quietHours')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                onUpdateProfile({
                  notifications: {
                    ...profile.notifications,
                    [key]: !profile.notifications[key],
                  },
                })
              }
              className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex items-center justify-between text-left hover:border-primary transition-colors"
            >
              <span className="font-label text-label-md text-dark-on-surface">{label}</span>
              <span className="font-mono text-mono-sm text-primary">
                {profile.notifications[key] ? t('common.on') : t('common.off')}
              </span>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
