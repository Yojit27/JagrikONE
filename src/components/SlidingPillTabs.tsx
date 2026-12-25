import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SlidingPillTabItem {
  id: string;
  label: React.ReactNode;
  count?: number;
  icon?: string;
  badge?: string;
  accent?: boolean;
}

interface SlidingPillTabsProps {
  items: SlidingPillTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function SlidingPillTabs({
  items,
  activeId,
  onChange,
  ariaLabel = 'Tabs',
  size = 'md',
  className = '',
}: SlidingPillTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const targetId = hoveredId ?? activeId;

  const measure = useCallback(() => {
    const el = buttonRefs.current[targetId];
    if (!el) return;
    setPillStyle({
      left: el.offsetLeft,
      width: el.offsetWidth,
      ready: true,
    });
  }, [targetId]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(measure);
      ro.observe(containerRef.current);
    }
    const fontsReady =
      typeof document !== 'undefined' && (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
    if (fontsReady) {
      fontsReady.then(measure).catch(() => {});
    }
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [measure]);

  const isXs = size === 'xs';
  const isSm = size === 'sm';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      onMouseLeave={() => setHoveredId(null)}
      className={`relative inline-flex items-center rounded-full bg-dark-card border border-dark-outline p-1 max-w-full overflow-x-auto scroll-px-2 scrollbar-none ${className}`}
    >
      {/* Animated sliding oval pill */}
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-0 rounded-full bg-dark-elevated border border-primary/45 pointer-events-none"
        style={{
          transform: `translateX(${pillStyle.left}px)`,
          width: `${pillStyle.width}px`,
          opacity: pillStyle.ready && pillStyle.width > 0 ? 1 : 0,
          transition:
            'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {items.map((item) => {
        const isActive = item.id === activeId;
        const isTargeted = item.id === targetId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onMouseEnter={() => setHoveredId(item.id)}
            onFocus={() => setHoveredId(item.id)}
            onBlur={() => setHoveredId(null)}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center gap-1 sm:gap-1.5 rounded-full whitespace-nowrap shrink-0 transition-colors duration-200 active:scale-[0.98] focus:outline-none focus-visible:ring-1 focus-visible:ring-primary ${
              isXs
                ? 'px-2.5 py-1 sm:px-3 sm:py-1.5 font-label text-[11px] sm:text-[12px]'
                : isSm
                ? 'px-3 py-1.5 font-label text-[12px]'
                : 'px-3.5 sm:px-4 py-1.5 min-h-9 font-label text-label-md'
            } ${
              isActive
                ? 'text-primary font-semibold'
                : isTargeted
                ? 'text-dark-on-surface'
                : item.accent
                ? 'text-primary/85 hover:text-primary'
                : 'text-dark-muted hover:text-dark-on-surface'
            }`}
          >
            {item.icon && (
              <span
                className={`material-symbols-outlined shrink-0 ${isXs || isSm ? 'text-[14px] sm:text-label-md' : 'text-title-md'}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={`font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                  isSm ? 'text-[10px]' : 'text-mono-sm'
                } ${
                  isActive
                    ? 'bg-primary/15 text-primary'
                    : 'bg-dark-surface text-dark-muted'
                }`}
              >
                {item.count}
              </span>
            )}
            {item.badge && (
              <span className="font-mono text-[9px] uppercase text-dark-muted">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
