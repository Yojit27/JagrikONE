import React, { useEffect, useRef, useState } from 'react';
import { CircuitShieldLogo } from './BrandSvgs';
import { MorphingWireframe } from './MorphingWireframe';
import { useLanguage } from '../i18n/LanguageContext';

interface LoadingScreenProps {
  runId: number;
  onHidden?: () => void;
}

type LoadingPhase = 'loading' | 'fading' | 'hidden';

export function LoadingScreen({ runId, onHidden }: LoadingScreenProps) {
  const { t } = useLanguage();
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<LoadingPhase>('loading');

  const intervalRef = useRef<number | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);
  const fadeTimeoutRef = useRef<number | null>(null);

  const clearAllTimers = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (fadeTimeoutRef.current !== null) {
      window.clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    clearAllTimers();
    setProgress(0);
    setPhase('loading');

    let current = 0;

    intervalRef.current = window.setInterval(() => {
      if (cancelled) return;
      current = Math.min(100, current + 3);
      setProgress(current);

      if (current >= 100) {
        if (intervalRef.current !== null) {
          window.clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        holdTimeoutRef.current = window.setTimeout(() => {
          if (cancelled) return;
          setPhase('fading');
          fadeTimeoutRef.current = window.setTimeout(() => {
            if (cancelled) return;
            setPhase('hidden');
            onHidden?.();
          }, 350);
        }, 250);
      }
    }, 40);

    return () => {
      cancelled = true;
      clearAllTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const handleSkip = () => {
    clearAllTimers();
    setPhase('hidden');
    onHidden?.();
  };

  if (phase === 'hidden') return null;

  return (
    <div
      role="dialog"
      aria-label="JagrikONE loading handshake"
      aria-hidden={phase === 'fading'}
      className={`fixed inset-0 w-screen h-dvh z-50 bg-dark-surface flex flex-col transition-opacity duration-[350ms] ease-out ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ transitionProperty: 'opacity', transitionDuration: '350ms' }}
    >
      {/* Chamfered Lime Corner Accents */}
      <div
        aria-hidden="true"
        className="hidden xl:block fixed top-0 left-0 w-24 h-2.5 bg-primary z-50 pointer-events-none"
        style={{ clipPath: 'polygon(0 0, 100% 0, 88% 100%, 0 100%)' }}
      />
      <div
        aria-hidden="true"
        className="hidden xl:block fixed top-0 right-0 w-24 h-2.5 bg-primary z-50 pointer-events-none"
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 12% 100%)' }}
      />

      <main className="w-full flex-1 flex flex-col justify-between px-5 sm:px-8 lg:px-10 py-6 min-w-0">
        {/* Top Row */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-3">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" aria-hidden="true" />
            <span className="font-mono text-mono-sm text-primary uppercase tracking-wider">
              {t('loading.status')}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <CircuitShieldLogo size={28} />
              <span className="font-headline text-title-md text-dark-on-surface">JagrikONE</span>
            </div>
            <button
              type="button"
              onClick={handleSkip}
              className="px-3.5 py-1.5 rounded-full bg-dark-elevated border border-primary/40 font-mono text-mono-sm text-primary hover:bg-primary hover:text-on-primary transition-colors duration-200 whitespace-nowrap"
            >
              {t('common.skip')}
            </button>
          </div>
        </div>

        {/* Center True Vertex-Morphing Wireframe */}
        <div className="flex items-center justify-center py-6">
          <MorphingWireframe size={240} />
        </div>

        {/* Bottom Row */}
        <div className="flex flex-col gap-gutter-md">
          <div className="w-full h-px bg-dark-outline relative overflow-hidden">
            <div
              className="h-full bg-primary transition-[width] duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-mono-sm text-dark-on-surface">
                {t('loading.tagline')}
              </span>
              <span className="font-body text-body-md text-dark-muted">
                {t('loading.promise')}
              </span>
            </div>
            <span
              className="font-mono font-bold text-primary tracking-widest tabular-nums"
              style={{ fontSize: 'clamp(2.75rem, 6vw, 4rem)', lineHeight: 1 }}
            >
              {String(progress).padStart(3, '0')}%
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
