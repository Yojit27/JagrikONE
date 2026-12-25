import React from 'react';
import { CircuitShieldLogo } from '../components/BrandSvgs';
import { LANGUAGES } from '../data/i18n';
import { useLanguage } from '../i18n/LanguageContext';

export type AppTheme = 'dark' | 'light';

interface OnboardingViewProps {
  userName: string;
  languageCode: string;
  theme: AppTheme;
  onSelectLanguage: (code: string) => void;
  onSelectTheme: (theme: AppTheme) => void;
  onOpenEmergency: () => void;
  onSkip: () => void;
  onComplete: () => void;
}

export function OnboardingView({
  userName,
  languageCode,
  theme,
  onSelectLanguage,
  onSelectTheme,
  onOpenEmergency,
  onSkip,
  onComplete,
}: OnboardingViewProps) {
  const { t } = useLanguage();
  const displayName = (userName || '').trim() || t('common.citizen');

  return (
    <div className="h-dvh w-full overflow-x-hidden overflow-y-auto lg:overflow-hidden flex flex-col bg-dark-surface text-dark-on-surface">
      {/* Compact Sticky Header (matches AuthView.tsx) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 shrink-0 w-full px-3 sm:px-5 md:px-6 lg:px-10 bg-dark-surface/95 backdrop-blur border-b border-dark-outline flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
          <span className="hidden md:inline-flex shrink-0">
            <CircuitShieldLogo size={30} />
          </span>
          <span className="inline-flex md:hidden shrink-0">
            <CircuitShieldLogo size={22} />
          </span>
          <span className="font-headline text-[14px] font-semibold md:text-title-lg tracking-tight text-dark-on-surface truncate">
            Jagrik<span className="text-primary">ONE</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="h-8 md:h-9 px-2 md:px-3 rounded-sm bg-dark-card border border-dark-outline font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-dark-muted uppercase flex items-center whitespace-nowrap">
            {t('onboard.stepChip')}
          </span>
          <button
            type="button"
            onClick={onOpenEmergency}
            className="h-8 md:h-9 px-2.5 md:px-3 rounded-sm bg-danger text-on-danger font-mono text-[10px] md:text-[11.5px] uppercase tracking-wider hover:opacity-90 transition-opacity flex items-center gap-1 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[15px] md:text-[16px]" aria-hidden="true">
              emergency
            </span>
            <span className="hidden sm:inline">{t('auth.emergencyBtn')}</span>
            <span className="sm:hidden">1930</span>
          </button>
        </div>
      </header>

      {/* Centered Single-Viewport Architectural Setup Card */}
      <main className="flex-1 min-h-0 flex items-start sm:items-center justify-center p-3 sm:p-5 md:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="view-enter relative w-full max-w-4xl bg-dark-card border border-dark-outline rounded-sm p-3 sm:p-5 md:p-7 flex flex-col gap-3 sm:gap-4 md:gap-5">
          {/* Chamfered lime corner ticks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-px -left-px w-3.5 h-3.5 border-t-2 border-l-2 border-primary"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-px -right-px w-3.5 h-3.5 border-b-2 border-r-2 border-primary"
          />

          {/* Top Intro */}
          <div className="flex flex-col gap-1 border-b border-dark-outline pb-3 md:pb-4">
            <span className="font-mono text-[10px] md:text-[11.5px] text-primary uppercase tracking-[0.06em]">
              {t('onboard.welcomePrefix')} {displayName.toUpperCase()}
            </span>
            <h1 className="font-headline text-[20px] sm:text-[24px] md:text-[28px] lg:text-[32px] leading-[1.18] tracking-[-0.02em] font-semibold text-dark-on-card">
              {t('onboard.headline')}
            </h1>
          </div>

          {/* Section A — Language (12 Indian Languages) */}
          <section className="flex flex-col gap-2 md:gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[10px] md:text-[11.5px] uppercase tracking-[0.05em] text-dark-muted">
                {t('onboard.langTitle')}
              </h2>
              <span className="font-mono text-[10px] md:text-[11px] text-primary uppercase">
                {LANGUAGES.find((l) => l.code === languageCode)?.shortLabel || 'EN'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LANGUAGES.map((item) => {
                const selected = languageCode === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    dir={item.dir || 'ltr'}
                    aria-pressed={selected}
                    onClick={() => onSelectLanguage(item.code)}
                    className={`h-9 md:h-11 px-2.5 md:px-3 rounded-sm border flex items-center justify-between gap-1.5 text-left transition-colors ${
                      selected
                        ? 'bg-primary text-on-primary border-primary font-semibold'
                        : 'bg-dark-surface border-dark-outline text-dark-on-surface hover:border-primary'
                    }`}
                  >
                    <span className="font-label text-[12px] md:text-[14px] truncate">
                      {item.nativeName}
                    </span>
                    <span
                      className={`font-mono text-[10px] uppercase shrink-0 ${
                        selected ? 'text-on-primary/80' : 'text-dark-muted'
                      }`}
                    >
                      {item.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section B — Appearance (Dark / Light Preview Cards) */}
          <section className="flex flex-col gap-2.5">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-dark-muted">
              {t('onboard.themeTitle')}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              {/* Dark Mode Card */}
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => onSelectTheme('dark')}
                className={`p-3 sm:p-3.5 rounded-sm border text-left flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 transition-colors ${
                  theme === 'dark'
                    ? 'bg-dark-elevated border-primary ring-1 ring-primary'
                    : 'bg-dark-surface border-dark-outline hover:border-primary'
                }`}
              >
                {/* Mini dark slate swatch */}
                <div
                  aria-hidden="true"
                  className="w-14 h-11 rounded-sm shrink-0 border border-[#36464C] bg-[#19272D] p-1.5 flex flex-col justify-between"
                >
                  <div className="w-full h-3 rounded-[2px] bg-[#1F3037] border border-[#36464C]" />
                  <div className="flex items-center justify-between gap-1">
                    <div className="h-1.5 flex-1 rounded-[1px] bg-[#ACB9BC]/40" />
                    <div className="w-3.5 h-2 rounded-[1px] bg-[#E0FF91]" />
                  </div>
                </div>

                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-sm text-dark-on-surface">
                      {t('onboard.darkLabel')}
                    </span>
                    {theme === 'dark' && (
                      <span
                        className="material-symbols-outlined text-[16px] text-primary shrink-0"
                        aria-hidden="true"
                      >
                        check_circle
                      </span>
                    )}
                  </div>
                  <span className="font-label text-[11px] text-dark-muted leading-tight truncate">
                    {t('onboard.darkDesc')}
                  </span>
                </div>
              </button>

              {/* Light Mode Card */}
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => onSelectTheme('light')}
                className={`p-3 sm:p-3.5 rounded-sm border text-left flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 transition-colors ${
                  theme === 'light'
                    ? 'bg-dark-elevated border-primary ring-1 ring-primary'
                    : 'bg-dark-surface border-dark-outline hover:border-primary'
                }`}
              >
                {/* Mini crisp paper swatch */}
                <div
                  aria-hidden="true"
                  className="w-14 h-11 rounded-sm shrink-0 border border-[#C8D4D8] bg-[#F2F5F6] p-1.5 flex flex-col justify-between"
                >
                  <div className="w-full h-3 rounded-[2px] bg-[#FFFFFF] border border-[#C8D4D8]" />
                  <div className="flex items-center justify-between gap-1">
                    <div className="h-1.5 flex-1 rounded-[1px] bg-[#4C6067]/45" />
                    <div className="w-3.5 h-2 rounded-[1px] bg-[#122026]" />
                  </div>
                </div>

                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-sm text-dark-on-surface">
                      {t('onboard.lightLabel')}
                    </span>
                    {theme === 'light' && (
                      <span
                        className="material-symbols-outlined text-[16px] text-primary shrink-0"
                        aria-hidden="true"
                      >
                        check_circle
                      </span>
                    )}
                  </div>
                  <span className="font-label text-[11px] text-dark-muted leading-tight truncate">
                    {t('onboard.lightDesc')}
                  </span>
                </div>
              </button>
            </div>
          </section>

          {/* Bottom Action Row */}
          <div className="border-t border-dark-outline pt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onSkip}
              className="min-h-11 sm:h-10 px-4 rounded-sm font-label text-sm text-dark-muted hover:text-dark-on-surface transition-colors"
            >
              {t('onboard.skip')}
            </button>

            <button
              type="button"
              onClick={onComplete}
              className="min-h-11 sm:h-10 px-5 rounded-sm bg-primary text-on-primary font-label text-sm font-semibold hover:bg-lime-soft transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>{t('onboard.continue')}</span>
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
