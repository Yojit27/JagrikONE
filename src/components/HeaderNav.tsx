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
        <div className="w-full px-5 sm:px-8 lg:px-10 h-14 lg:h-16 flex items-center justify-between gap-2 min-w-0">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="flex items-center gap-2 shrink-0 focus-visible:outline-primary"
          >
            <span className="hidden sm:inline-flex">
              <CircuitShieldLogo size={30} />
            </span>
            <span className="inline-flex sm:hidden">
              <CircuitShieldLogo size={28} />
            </span>
            <span className="font-headline text-title-lg tracking-tight text-dark-on-surface whitespace-nowrap">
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
                  className={`relative z-10 px-2 xl:px-2.5 py-1.5 rounded-full font-label text-[12px] xl:text-[13px] whitespace-nowrap transition-colors duration-200 shrink-0 ${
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
          <div className="flex items-center gap-gutter-xs shrink-0">
            {activeTab !== 'home' && (
              <button
                type="button"
                onClick={onOpenEmergency}
                aria-label={t('common.emergency1930')}
                title={t('common.emergency1930')}
                className="inline-flex items-center gap-1 min-h-9 px-2.5 rounded-full bg-danger-surface border border-danger text-on-danger-surface font-mono text-mono-sm hover:bg-danger hover:text-on-danger transition-colors whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  emergency
                </span>
                <span className="hidden xl:inline">1930</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenLanguage}
              aria-label={t('common.chooseLanguage')}
              className="inline-flex items-center gap-1 min-h-9 px-2.5 sm:px-3 rounded-full bg-dark-card border border-dark-outline text-dark-on-card font-mono text-mono-sm hover:border-primary transition-colors duration-200 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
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
              className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors duration-200 ${
                activeTab === 'profile'
                  ? 'bg-dark-elevated border-primary text-primary'
                  : 'bg-dark-card border-dark-outline text-dark-on-card hover:border-primary'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                person
              </span>
            </button>

            {/* Mobile / Tablet / Small-Laptop Hamburger Drawer Trigger (< xl) */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('nav.openMenu')}
              className="inline-flex xl:hidden items-center justify-center w-9 h-9 rounded-full bg-dark-card border border-primary/50 text-primary hover:bg-dark-elevated transition-colors"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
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
            className="drawer-enter w-72 max-w-[82vw] h-full bg-dark-card border-l border-dark-outline p-gutter-lg flex flex-col gap-gutter-sm overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-gutter-sm border-b border-dark-outline">
              <span className="font-mono text-mono-sm text-primary uppercase">{t('nav.navigation')}</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('nav.closeMenu')}
                className="w-9 h-9 rounded-full bg-dark-elevated border border-dark-outline text-dark-on-elevated flex items-center justify-center"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`px-4 py-2.5 rounded-full flex items-center gap-3 font-label text-label-md text-left transition-colors ${
                    isActive
                      ? 'bg-dark-elevated border border-primary/40 text-primary'
                      : 'text-dark-on-card hover:bg-dark-elevated border border-transparent'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-title-md ${
                      isActive ? 'text-primary' : item.id === 'profile' ? 'text-dark-muted' : 'text-primary'
                    }`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{t(`nav.${item.id}` as any)}</span>
                </button>
              );
            })}

            <div className="mt-auto pt-gutter-md border-t border-dark-outline flex flex-col gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenEmergency();
                }}
                className="w-full px-4 py-3 rounded-sm bg-danger-surface border border-danger text-on-danger-surface flex items-center justify-between font-label text-label-md"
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
              <p className="font-label text-label-sm text-dark-muted">
                {t('nav.brandSub')}
              </p>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
