import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CommunityReport, CyberCase, NavTab, Profile } from '../lib/supabaseSchema';
import { CircuitShieldLogo } from './BrandSvgs';
import { NotificationPopover } from './NotificationPopover';
import { LANGUAGES } from '../data/i18n';
import { useLanguage } from '../i18n/LanguageContext';

interface HeaderNavProps {
  activeTab: NavTab;
  languageCode: string;
  profile?: Profile;
  cases?: CyberCase[];
  communityReports?: CommunityReport[];
  onSelectTab: (tab: NavTab) => void;
  onOpenLanguage: () => void;
  onOpenEmergency: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; icon: string; shortLabel?: string }> = [
  { id: 'home', icon: 'home' },
  { id: 'check', icon: 'verified_user' },
  { id: 'report', icon: 'flag' },
  { id: 'cases', icon: 'folder_open', shortLabel: 'Cases' },
  { id: 'nearby', icon: 'location_on', shortLabel: 'Nearby' },
  { id: 'map', icon: 'map', shortLabel: 'Map' },
  { id: 'awareness', icon: 'school' },
  { id: 'procedure', icon: 'account_tree' },
  { id: 'help', icon: 'chat' },
  { id: 'about', icon: 'info' },
  { id: 'profile', icon: 'person' },
];

export function HeaderNav({
  activeTab,
  languageCode,
  profile,
  cases = [],
  communityReports = [],
  onSelectTab,
  onOpenLanguage,
  onOpenEmergency,
}: HeaderNavProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const sliderRef = useRef<HTMLSpanElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { t } = useLanguage();
  const currentLang = LANGUAGES.find((l) => l.code === languageCode) || LANGUAGES[0];

  const moveSliderTo = useCallback((tabId: NavTab) => {
    const navEl = navRef.current;
    const sliderEl = sliderRef.current;
    const btnEl = tabRefs.current[tabId];
    if (!navEl || !sliderEl || !btnEl) return;
    const navRect = navEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    if (navRect.width === 0 || btnRect.width === 0) return;
    const x = btnRect.left - navRect.left - navEl.clientLeft - 4;
    sliderEl.style.width = `${btnRect.width}px`;
    sliderEl.style.transform = `translateX(${x}px)`;
    sliderEl.style.opacity = '1';
  }, []);

  useLayoutEffect(() => {
    moveSliderTo(activeTab);
    const onResize = () => moveSliderTo(activeTab);
    window.addEventListener('resize', onResize);

    let ro: ResizeObserver | null = null;
    if (navRef.current && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => moveSliderTo(activeTab));
      ro.observe(navRef.current);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) moveSliderTo(activeTab);
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [activeTab, languageCode, moveSliderTo]);

  const handleNav = (tab: NavTab) => {
    onSelectTab(tab);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {/* Chamfered Lime Corner Accents (desktop xl) */}
      <div
        aria-hidden="true"
        className="hidden xl:block fixed top-0 left-0 w-24 h-2.5 bg-primary z-40 pointer-events-none"
        style={{ clipPath: 'polygon(0 0, 100% 0, 88% 100%, 0 100%)' }}
      />
      <div
        aria-hidden="true"
        className="hidden xl:block fixed top-0 right-0 w-24 h-2.5 bg-primary z-40 pointer-events-none"
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 12% 100%)' }}
      />

      {/* Single Top Architectural Bar (Desktop + Mobile, NO bottom mobile nav bar) */}
      <header className="sticky top-0 z-30 w-full bg-dark-surface/95 backdrop-blur border-b border-dark-outline">
        <div className="w-full px-3 h-[52px] sm:px-5 sm:h-14 md:h-16 md:px-6 lg:px-10 flex items-center justify-between gap-2 min-w-0">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-1.5 md:gap-2 min-w-0 shrink focus-visible:outline-primary active:scale-[0.98] transition-transform"
          >
            <span className="hidden md:inline-flex shrink-0">
              <CircuitShieldLogo size={30} />
            </span>
            <span className="inline-flex md:hidden shrink-0">
              <CircuitShieldLogo size={22} />
            </span>
            <span className="font-headline text-[14px] font-semibold md:text-title-lg tracking-tight text-dark-on-surface truncate">
              JagrikONE
            </span>
          </button>

          {/* Desktop 11-Tab Oval Pill Navigation with Sliding Indicator (single line at xl+) */}
          <nav
            ref={navRef}
            aria-label="Primary"
            onMouseLeave={() => moveSliderTo(activeTab)}
            className="hidden xl:flex items-center relative rounded-full bg-dark-card border border-dark-outline p-1 min-w-0 shrink"
          >
            <span
              ref={sliderRef}
              aria-hidden="true"
              className="nav-pill-slider absolute left-1 top-1 bottom-1 rounded-full bg-dark-elevated border border-primary/40 pointer-events-none"
              style={{ width: 60, transform: 'translateX(0px)' }}
            />
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              const desktopLabel = item.shortLabel
                ? t(`nav.${item.id}Short` as any)
                : t(`nav.${item.id}` as any);
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[item.id] = el;
                  }}
                  type="button"
                  onMouseEnter={() => moveSliderTo(item.id)}
                  onClick={() => handleNav(item.id)}
                  className={`relative z-10 px-2.5 xl:px-3 py-1.5 rounded-full font-label text-[13px] xl:text-[14px] whitespace-nowrap transition-colors duration-200 shrink-0 ${
                    isActive
                      ? 'text-primary'
                      : 'text-dark-muted hover:text-dark-on-surface'
                  }`}
                >
                  {desktopLabel}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-gutter-xs shrink-0">
            {activeTab !== 'home' && (
              <button
                type="button"
                onClick={onOpenEmergency}
                aria-label={t('common.emergency1930')}
                title={t('common.emergency1930')}
                className="inline-flex items-center justify-center gap-1 h-8 w-8 md:h-9 md:w-auto md:px-2.5 rounded-full bg-danger-surface border border-danger text-on-danger-surface font-mono text-[11px] md:text-mono-sm hover:bg-danger hover:text-on-danger transition-colors whitespace-nowrap active:scale-[0.96]"
              >
                <span className="material-symbols-outlined text-[16px] md:text-title-md" aria-hidden="true">
                  emergency
                </span>
                <span className="hidden xl:inline">1930</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenLanguage}
              aria-label={t('common.chooseLanguage')}
              className="inline-flex items-center gap-1 h-8 px-2 md:h-9 md:px-3 rounded-full bg-dark-card border border-dark-outline text-dark-on-card font-mono text-[11px] md:text-mono-sm hover:border-primary transition-colors duration-200 whitespace-nowrap active:scale-[0.96]"
            >
              <span className="material-symbols-outlined text-[15px] md:text-title-md" aria-hidden="true">
                language
              </span>
              <span>{currentLang.shortLabel}</span>
            </button>

            {profile && (
              <NotificationPopover
                profile={profile}
                cases={cases}
                communityReports={communityReports}
                onSelectTab={(tab) => handleNav(tab)}
              />
            )}

            <button
              type="button"
              onClick={() => handleNav('profile')}
              aria-label={t('nav.profile')}
              className={`inline-flex items-center justify-center w-8 h-8 md:w-9 md:h-9 rounded-full border transition-colors duration-200 active:scale-[0.96] ${
                activeTab === 'profile'
                  ? 'bg-dark-elevated border-primary text-primary'
                  : 'bg-dark-card border-dark-outline text-dark-on-card hover:border-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px] md:text-title-md" aria-hidden="true">
                person
              </span>
            </button>

            {/* Mobile / Tablet / Small-Laptop Hamburger Drawer Trigger (< xl) */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('nav.openMenu')}
              className="inline-flex xl:hidden items-center justify-center w-8 h-8 md:w-9 md:h-9 rounded-full bg-dark-card border border-primary/50 text-primary hover:bg-dark-elevated transition-colors active:scale-[0.96]"
            >
              <span className="material-symbols-outlined text-[18px] md:text-title-md" aria-hidden="true">
                menu
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / <xl Right-Side Slide-Out Drawer (strictly NO bottom nav bar) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('nav.sidebarAria')}
          onClick={() => setDrawerOpen(false)}
          className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/85 flex justify-end xl:hidden"
        >
          <nav
            onClick={(e) => e.stopPropagation()}
            className="drawer-enter w-[82vw] max-w-[300px] h-dvh bg-dark-card border-l border-dark-outline px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-1.5 overflow-hidden"
          >
            <div className="flex items-center justify-between pb-3 border-b border-dark-outline shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <CircuitShieldLogo size={22} />
                <span className="font-mono text-mono-sm text-primary uppercase truncate">
                  {t('nav.navigation')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('nav.closeMenu')}
                className="w-10 h-10 rounded-full bg-dark-elevated border border-dark-outline text-dark-on-elevated flex items-center justify-center active:scale-[0.95] transition-transform shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none py-1 flex flex-col gap-1">
              {NAV_ITEMS.map((item, idx) => {
                const isActive = activeTab === item.id;
                const showDivider = idx === 4 || idx === 6 || idx === 9;
                return (
                  <React.Fragment key={item.id}>
                    {showDivider && (
                      <div className="my-1.5 h-px bg-dark-outline/80 mx-2" aria-hidden="true" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full min-h-11 px-3.5 py-2.5 rounded-full flex items-center gap-3 font-label text-[15px] text-left transition-colors active:scale-[0.98] ${
                        isActive
                          ? 'bg-dark-elevated border border-primary/45 text-primary font-semibold'
                          : 'text-dark-on-card hover:bg-dark-elevated border border-transparent'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-[20px] shrink-0 ${
                          isActive
                            ? 'text-primary'
                            : item.id === 'profile'
                            ? 'text-dark-muted'
                            : 'text-primary'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{t(`nav.${item.id}` as any)}</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            <div className="pt-3 border-t border-dark-outline flex flex-col gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenEmergency();
                }}
                className="w-full min-h-11 px-4 py-2.5 rounded-sm bg-danger-surface border border-danger text-on-danger-surface flex items-center justify-between font-label text-[14px] font-semibold active:scale-[0.98] transition-transform"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-danger" aria-hidden="true">
                    emergency
                  </span>
                  <span>{t('nav.dial1930')}</span>
                </span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  north_east
                </span>
              </button>
              <p className="font-label text-[11px] text-dark-muted leading-snug">
                {t('nav.brandSub')}
              </p>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
