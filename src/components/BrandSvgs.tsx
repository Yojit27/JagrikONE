import React from 'react';

export function CircuitShieldLogo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className="shrink-0">
      <g stroke="var(--circuit-cyan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M32 16V8" />
        <path d="M32 47.5V56" />
        <path d="M26 18V12H16" />
        <path d="M21 24H12V18" />
        <path d="M21 32H10" />
        <path d="M22 38H12V44" />
        <path d="M26 44V51H16" />
        <path d="M38 18V12H48" />
        <path d="M43 24H52V18" />
        <path d="M43 32H54" />
        <path d="M42 38H52V44" />
        <path d="M38 44V51H48" />
      </g>
      <g fill="var(--circuit-cyan)">
        <circle cx="32" cy="6" r="2.3" />
        <circle cx="32" cy="58" r="2.3" />
        <circle cx="14" cy="12" r="2.3" />
        <circle cx="12" cy="16" r="2.3" />
        <circle cx="8" cy="32" r="2.3" />
        <circle cx="12" cy="46" r="2.3" />
        <circle cx="14" cy="51" r="2.3" />
        <circle cx="50" cy="12" r="2.3" />
        <circle cx="52" cy="16" r="2.3" />
        <circle cx="56" cy="32" r="2.3" />
        <circle cx="52" cy="46" r="2.3" />
        <circle cx="50" cy="51" r="2.3" />
      </g>
      <path
        d="M32 16L43 20.5V30.5C43 38.5 38.2 44.8 32 47.5C25.8 44.8 21 38.5 21 30.5V20.5L32 16Z"
        fill="#1F3037"
        stroke="#E0FF91"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="29" r="3.2" fill="#E0FF91" />
      <path d="M30.4 31.5H33.6L34.4 38H29.6L30.4 31.5Z" fill="#E0FF91" />
    </svg>
  );
}

export function CubeLockMorphSvg({
  size = 204,
  variant = 'hero',
  compact = false,
}: {
  size?: number;
  variant?: 'hero' | 'loader';
  compact?: boolean;
}) {
  const cubeClass = variant === 'loader' ? 'morph-cube-loader' : 'morph-cube';
  const lockClass = variant === 'loader' ? 'morph-lock-loader' : 'morph-lock';

  if (compact) {
    return (
      <svg width={size} height={size} viewBox="0 0 180 180" fill="none" aria-hidden="true" className="shrink-0">
        <g className={cubeClass}>
          <path d="M90 22L148 56V124L90 158L32 124V56L90 22Z" stroke="#36464C" strokeWidth="3" />
          <path
            d="M90 40L132 65V115L90 140L48 115V65L90 40Z"
            stroke="#E0FF91"
            strokeWidth="3"
            strokeDasharray="6 6"
            className="animate-dash-flow"
          />
          <rect x="80" y="80" width="20" height="20" fill="#E0FF91" />
        </g>
        <g className={lockClass}>
          <path
            d="M62 76V56C62 40.536 74.536 28 90 28C105.464 28 118 40.536 118 56V76"
            stroke="#E0FF91"
            strokeWidth="4"
            strokeDasharray="6 6"
            className="animate-dash-flow"
          />
          <rect x="46" y="76" width="88" height="70" rx="8" stroke="#E0FF91" strokeWidth="3" fill="#1F3037" />
          <circle cx="90" cy="108" r="10" fill="#E0FF91" />
          <rect x="87" y="114" width="6" height="14" rx="2" fill="#E0FF91" />
        </g>
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 180 180" fill="none" aria-hidden="true">
      {/* Ambient Satellite Dots */}
      <rect x="18" y="32" width="4" height="4" fill="#36464C" />
      <rect x="158" y="38" width="4" height="4" fill="#36464C" />
      <rect x="150" y="144" width="4" height="4" fill="#36464C" />
      <rect x="24" y="138" width="4" height="4" fill="#36464C" />
      <circle
        cx="90"
        cy="90"
        r={variant === 'loader' ? 78 : 76}
        stroke="#36464C"
        strokeWidth="1"
        strokeDasharray="3 6"
      />

      {/* Phase A: Isometric Dot-Matrix Cube */}
      <g className={cubeClass}>
        <path d="M90 20L150 55V125L90 160L30 125V55L90 20Z" stroke="#36464C" strokeWidth="1.5" />
        <path d="M90 20V90M90 90L150 55M90 90L30 55M90 90V160" stroke="#36464C" strokeWidth="1.5" />
        <path
          d="M90 38L134 64V116L90 142L46 116V64L90 38Z"
          stroke="#E0FF91"
          strokeWidth={variant === 'loader' ? 2 : 1.75}
          strokeDasharray="4 4"
          className="animate-dash-flow"
        />
        <path
          d="M90 38V90M90 90L134 64M90 90L46 64"
          stroke="#E0FF91"
          strokeWidth="1"
          strokeOpacity="0.45"
        />
        <rect x="82" y="82" width="16" height="16" fill="#E0FF91" className="animate-node-pulse" />
        <rect x="86" y="34" width="8" height="8" fill="#E0FF91" className="animate-node-pulse-delay" />
        <rect x="130" y="60" width="8" height="8" fill="#E0FF91" className="animate-node-pulse" />
        <rect x="42" y="60" width="8" height="8" fill="#E0FF91" className="animate-node-pulse-delay" />
        <rect x="86" y="138" width="8" height="8" fill="#E0FF91" className="animate-node-pulse" />
      </g>

      {/* Phase B: Architectural Dot-Matrix Padlock */}
      <g className={lockClass}>
        <path
          d="M62 76V56C62 40.536 74.536 28 90 28C105.464 28 118 40.536 118 56V76"
          stroke="#E0FF91"
          strokeWidth="2"
          strokeDasharray="4 4"
          className="animate-dash-flow"
        />
        <path
          d="M70 76V56C70 44.954 78.954 36 90 36C101.046 36 110 44.954 110 56V76"
          stroke="#36464C"
          strokeWidth="1.5"
        />
        <rect
          x="44"
          y="76"
          width="92"
          height="72"
          rx="8"
          stroke="#36464C"
          strokeWidth="1.5"
          fill="#1F3037"
          fillOpacity="0.6"
        />
        <rect
          x="52"
          y="84"
          width="76"
          height="56"
          rx="4"
          stroke="#E0FF91"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          className="animate-dash-flow"
        />
        <circle cx="90" cy="108" r="9" fill="#E0FF91" className="animate-node-pulse" />
        <rect x="87" y="114" width="6" height="14" rx="2" fill="#E0FF91" />
        <rect x="40" y="72" width="8" height="8" fill="#E0FF91" className="animate-node-pulse-delay" />
        <rect x="132" y="72" width="8" height="8" fill="#E0FF91" className="animate-node-pulse" />
        <rect x="40" y="144" width="8" height="8" fill="#E0FF91" className="animate-node-pulse" />
        <rect x="132" y="144" width="8" height="8" fill="#E0FF91" className="animate-node-pulse-delay" />
      </g>
    </svg>
  );
}
