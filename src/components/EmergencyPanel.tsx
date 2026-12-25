import React, { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

interface EmergencyPanelProps {
  open: boolean;
  affectedBank?: string;
  onClose: () => void;
  onPrepareCase: () => void;
}

const STEP_COUNT = 5;

/**
 * 100% Static, Zero-AI, Zero-Network Full-Viewport Emergency 1930 Panel.
 * Always works instantly even if offline or AI services are unavailable.
 */
export function EmergencyPanel({ open, affectedBank, onClose, onPrepareCase }: EmergencyPanelProps) {
  const { t } = useLanguage();
  const [checked, setChecked] = useState<boolean[]>(() =>
    Array.from({ length: STEP_COUNT }, () => false)
  );

  // Lock background body scroll and support Escape key while open
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const steps = [
    t('emg.step1'),
    t('emg.step2'),
    t('emg.step3'),
    t('emg.step4'),
    t('emg.step5'),
  ];
  const doneCount = checked.filter(Boolean).length;

  const toggle = (idx: number) => {
    setChecked((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-guide-title"
      className="backdrop-enter fixed inset-0 z-[100] w-screen h-dvh overflow-y-auto overflow-x-clip bg-danger-surface text-on-danger-surface flex flex-col"
    >
      {/* Sticky Full-Width Top Bar */}
      <header className="sticky top-0 z-10 w-full bg-danger-surface border-b border-danger/60 px-4 sm:px-8 lg:px-10 py-3 sm:py-4 flex items-center justify-between gap-3 sm:gap-4 shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span className="px-2.5 py-1 rounded-sm bg-danger text-on-danger font-mono text-mono-sm uppercase tracking-wider shrink-0">
            {t('hero.criticalBadge')}
          </span>
          <span
            className="material-symbols-outlined text-headline-md text-danger shrink-0"
            aria-hidden="true"
          >
            emergency
          </span>
          <h2
            id="emergency-guide-title"
            className="font-headline text-title-lg sm:text-headline-md text-on-danger-surface min-w-0 break-words"
          >
            {t('emg.title')}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="w-10 h-10 shrink-0 rounded-full bg-dark-surface/40 border border-danger/70 text-on-danger-surface flex items-center justify-center hover:bg-danger hover:text-on-danger transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            close
          </span>
        </button>
      </header>

      {/* Full-Width Architectural Body */}
      <div className="flex-1 w-full grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-danger/40 min-w-0">
        {/* Left Action Column */}
        <section className="lg:col-span-5 p-4 sm:p-8 lg:p-10 flex flex-col justify-between gap-5 sm:gap-6 bg-dark-surface/20 min-w-0">
          <div className="flex flex-col gap-5">
            <span className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-sm bg-dark-surface/45 border border-danger/50 font-mono text-mono-sm text-on-danger-surface/90 uppercase">
              <span className="w-2 h-2 rounded-full bg-danger shrink-0" aria-hidden="true" />
              <span>{t('emg.offlineBadge')}</span>
            </span>

            <p className="font-body text-body-md sm:text-title-md text-on-danger-surface/95 leading-relaxed">
              {t('emg.desc')}
            </p>

            <div className="flex flex-col gap-3 pt-2">
              <a
                href="tel:1930"
                className="group w-full min-h-16 px-6 py-4 rounded-sm bg-danger text-on-danger text-xl font-bold font-headline flex items-center justify-between gap-3 hover:opacity-95 transition-opacity"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className="material-symbols-outlined text-headline-lg shrink-0"
                    aria-hidden="true"
                  >
                    call
                  </span>
                  <span className="truncate">{t('emg.callNow')}</span>
                </span>
                <span className="material-symbols-outlined cta-arrow shrink-0" aria-hidden="true">
                  north_east
                </span>
              </a>

              <a
                href="https://cybercrime.gov.in"
                target="_blank"
                rel="noopener noreferrer"
                className="group w-full min-h-16 px-6 py-4 rounded-sm bg-dark-card border border-danger text-dark-on-card flex flex-col justify-center gap-0.5 hover:bg-dark-elevated transition-colors"
              >
                <span className="inline-flex items-center justify-between gap-2 font-title text-title-md">
                  <span className="truncate">{t('emg.openNcrp')}</span>
                  <span
                    className="material-symbols-outlined cta-arrow text-danger shrink-0"
                    aria-hidden="true"
                  >
                    open_in_new
                  </span>
                </span>
                <span className="font-mono text-mono-sm text-dark-muted truncate">
                  {t('emg.ncrpSub')}
                </span>
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-4 pt-6 border-t border-danger/35">
            <div className="flex flex-col sm:flex-row lg:flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPrepareCase();
                }}
                className="group w-full inline-flex items-center justify-between gap-2 min-h-12 px-5 py-3 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors"
              >
                <span>{t('emg.prepareCase')}</span>
                <span className="material-symbols-outlined text-title-md cta-arrow shrink-0" aria-hidden="true">
                  arrow_forward
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full inline-flex items-center justify-center min-h-11 px-4 py-2.5 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-label-md hover:border-primary transition-colors"
              >
                {t('emg.return')}
              </button>
            </div>
          </div>
        </section>

        {/* Right Golden-Hour Checklist Column */}
        <section className="lg:col-span-7 p-4 sm:p-8 lg:p-10 flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-danger/35">
            <h3 className="font-headline text-title-lg sm:text-headline-md text-on-danger-surface">
              {t('emg.checklistTitle')}
            </h3>
            <span
              aria-live="polite"
              className="px-3 py-1 rounded-full bg-dark-surface/50 border border-danger/55 font-mono text-mono-sm text-on-danger-surface tabular-nums whitespace-nowrap"
            >
              {doneCount} / {steps.length} {t('common.done')}
            </span>
          </div>

          {affectedBank && (
            <div className="p-4 rounded-sm bg-danger text-on-danger flex items-start gap-3">
              <span className="material-symbols-outlined text-title-lg shrink-0 mt-0.5" aria-hidden="true">
                account_balance
              </span>
              <span className="font-title text-title-md leading-snug">
                {t('bank.emergencyNote').replace('{bank}', affectedBank)}
              </span>
            </div>
          )}

          <ol className="flex-1 flex flex-col justify-between gap-3 list-none p-0 m-0">
            {steps.map((step, idx) => (
              <li key={idx} className="flex-1 flex">
                <button
                  type="button"
                  aria-pressed={checked[idx]}
                  onClick={() => toggle(idx)}
                  className={`w-full text-left p-4 sm:p-5 rounded-sm border transition-colors flex items-start gap-4 min-w-0 ${
                    checked[idx]
                      ? 'bg-safe-surface border-safe text-on-safe-surface'
                      : 'bg-dark-surface/45 border-danger/50 text-on-danger-surface hover:border-danger hover:bg-dark-surface/65'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-headline-md shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    {checked[idx] ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span className="flex flex-col gap-1 min-w-0">
                    <span className="font-mono text-mono-sm opacity-80 uppercase tabular-nums">
                      {t('common.step')} 0{idx + 1}
                    </span>
                    <span
                      className={`font-body text-body-md sm:text-title-md leading-snug break-words ${
                        checked[idx] ? 'line-through opacity-85' : ''
                      }`}
                    >
                      {step}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* Full-Width Bottom Footer Strip */}
      <footer className="w-full border-t border-danger/40 px-4 sm:px-8 lg:px-10 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] font-mono text-xs text-on-danger-surface/80 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-dark-surface/25">
        <span>{t('emg.offlineBadge')}</span>
        <span>{t('emg.note')}</span>
      </footer>
    </div>
  );
}

