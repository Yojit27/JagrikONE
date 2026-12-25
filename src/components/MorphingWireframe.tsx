import React, { useEffect, useRef } from 'react';

interface Point {
  x: number;
  y: number;
}

interface ShapeDef {
  vertices: Point[]; // Exactly 16 vertices in 180x180 coordinate space
  edges: Array<[number, number]>;
  limeEdges: Array<[number, number]>;
  nodeSizes: number[];
}

const CX = 90;
const CY = 90;
const VIEWBOX = 180;

const SHAPES: ShapeDef[] = [
  // 0: Isometric Cube
  {
    vertices: [
      { x: 90, y: 20 },  { x: 120, y: 37 }, { x: 150, y: 55 }, { x: 150, y: 90 },
      { x: 150, y: 125 },{ x: 120, y: 142 },{ x: 90, y: 160 }, { x: 60, y: 142 },
      { x: 30, y: 125 }, { x: 30, y: 90 },  { x: 30, y: 55 },  { x: 60, y: 37 },
      { x: 90, y: 42 },  { x: 132, y: 66 }, { x: 90, y: 90 },  { x: 48, y: 66 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [0, 14], [2, 14], [6, 14], [10, 14],
    ],
    limeEdges: [
      [12, 13], [13, 4], [4, 6], [6, 8], [8, 15], [15, 12],
      [12, 14], [13, 14], [15, 14],
    ],
    nodeSizes: [5, 3.5, 5, 3.5, 5, 3.5, 5, 3.5, 5, 3.5, 5, 3.5, 6, 6, 7, 6],
  },
  // 1: Padlock
  {
    vertices: [
      { x: 90, y: 24 },  { x: 112, y: 30 }, { x: 120, y: 50 }, { x: 120, y: 74 },
      { x: 138, y: 74 }, { x: 138, y: 146 },{ x: 90, y: 146 }, { x: 42, y: 146 },
      { x: 42, y: 74 },  { x: 60, y: 74 },  { x: 60, y: 50 },  { x: 68, y: 30 },
      { x: 90, y: 84 },  { x: 124, y: 110 },{ x: 90, y: 108 }, { x: 56, y: 110 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [3, 9], [4, 8],
    ],
    limeEdges: [
      [11, 0], [0, 1], [1, 2], [2, 3], [9, 10], [10, 11],
      [12, 13], [13, 6], [6, 15], [15, 12], [14, 6],
    ],
    nodeSizes: [5, 4, 4, 6, 5, 6, 5, 6, 5, 6, 4, 4, 4.5, 4.5, 7, 4.5],
  },
  // 2: Shield
  {
    vertices: [
      { x: 90, y: 18 },  { x: 122, y: 28 }, { x: 148, y: 38 }, { x: 148, y: 74 },
      { x: 142, y: 112 },{ x: 120, y: 140 },{ x: 90, y: 162 }, { x: 60, y: 140 },
      { x: 38, y: 112 }, { x: 32, y: 74 },  { x: 32, y: 38 },  { x: 58, y: 28 },
      { x: 90, y: 40 },  { x: 126, y: 66 }, { x: 90, y: 92 },  { x: 54, y: 66 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [0, 14], [14, 6],
    ],
    limeEdges: [
      [12, 13], [13, 6], [6, 15], [15, 12],
      [12, 14], [13, 14], [15, 14], [10, 12], [2, 12],
    ],
    nodeSizes: [6, 3.5, 5, 3.5, 4, 3.5, 7, 3.5, 4, 3.5, 5, 3.5, 5, 5, 7, 5],
  },
  // 3: Radar Hexagon / Eye
  {
    vertices: [
      { x: 90, y: 30 },  { x: 122, y: 44 }, { x: 152, y: 72 }, { x: 162, y: 90 },
      { x: 152, y: 108 },{ x: 122, y: 136 },{ x: 90, y: 150 }, { x: 58, y: 136 },
      { x: 28, y: 108 }, { x: 18, y: 90 },  { x: 28, y: 72 },  { x: 58, y: 44 },
      { x: 90, y: 60 },  { x: 118, y: 90 }, { x: 90, y: 90 },  { x: 62, y: 90 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [9, 15], [13, 3],
    ],
    limeEdges: [
      [12, 13], [13, 6], [6, 15], [15, 12],
      [12, 14], [13, 14], [15, 14], [14, 6],
    ],
    nodeSizes: [5, 3.5, 4, 6, 4, 3.5, 5, 3.5, 4, 6, 4, 3.5, 5, 5, 7, 5],
  },
  // 4: Diamond / Octahedron Prism
  {
    vertices: [
      { x: 90, y: 18 },  { x: 116, y: 48 }, { x: 148, y: 74 }, { x: 158, y: 90 },
      { x: 142, y: 112 },{ x: 116, y: 134 },{ x: 90, y: 162 }, { x: 64, y: 134 },
      { x: 38, y: 112 }, { x: 22, y: 90 },  { x: 32, y: 74 },  { x: 64, y: 48 },
      { x: 90, y: 62 },  { x: 126, y: 90 }, { x: 90, y: 90 },  { x: 54, y: 90 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [0, 3], [3, 6], [6, 9], [9, 0],
    ],
    limeEdges: [
      [0, 13], [13, 6], [6, 15], [15, 0],
      [12, 13], [13, 14], [14, 15], [15, 12],
      [9, 15], [13, 3],
    ],
    nodeSizes: [6, 3.5, 4, 6, 4, 3.5, 6, 3.5, 4, 6, 4, 3.5, 5, 5, 7, 5],
  },
  // 5: Lattice Star
  {
    vertices: [
      { x: 90, y: 18 },  { x: 108, y: 58 }, { x: 152, y: 54 }, { x: 128, y: 90 },
      { x: 152, y: 126 },{ x: 108, y: 122 },{ x: 90, y: 162 }, { x: 72, y: 122 },
      { x: 28, y: 126 }, { x: 52, y: 90 },  { x: 28, y: 54 },  { x: 72, y: 58 },
      { x: 90, y: 52 },  { x: 122, y: 108 },{ x: 90, y: 90 },  { x: 58, y: 108 },
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6],
      [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 0],
      [0, 4], [4, 8], [8, 0], [2, 6], [6, 10], [10, 2],
    ],
    limeEdges: [
      [12, 13], [13, 15], [15, 12],
      [12, 14], [13, 14], [15, 14],
      [0, 12], [4, 13], [8, 15],
    ],
    nodeSizes: [6, 3.5, 6, 3.5, 6, 3.5, 6, 3.5, 6, 3.5, 6, 3.5, 5, 5, 7, 5],
  },
];

const HOLD_MS = 1400;
const MORPH_MS = 1100;
const CYCLE_MS = HOLD_MS + MORPH_MS;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface MorphingWireframeProps {
  size?: number;
  compact?: boolean;
  className?: string;
}

/**
 * DPR-scaled HTML5 <canvas> wireframe morphing directly inside requestAnimationFrame.
 * Avoids React stale closures and SVG transform-box quirks; React StrictMode safe.
 */
export function MorphingWireframe({
  size = 210,
  compact = false,
  className = '',
}: MorphingWireframeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const scale = (size / VIEWBOX) * dpr;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let active = true;
    let startTime: number | null = null;

    const drawFrame = (rawElapsed: number) => {
      const elapsed = Number.isFinite(rawElapsed) ? Math.max(0, rawElapsed) : 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);

      const count = SHAPES.length;
      const totalCycle = CYCLE_MS * count;
      const pos = prefersReduced ? 0 : ((elapsed % totalCycle) + totalCycle) % totalCycle;
      const shapeIdx = ((Math.floor(pos / CYCLE_MS) % count) + count) % count;
      const nextIdx = (shapeIdx + 1) % count;
      const localMs = pos - shapeIdx * CYCLE_MS;

      const isMorphing = !prefersReduced && localMs > HOLD_MS;
      const rawT = isMorphing ? Math.max(0, Math.min(1, (localMs - HOLD_MS) / MORPH_MS)) : 0;
      const t = easeInOutCubic(rawT);
      const swirl = isMorphing ? Math.sin(rawT * Math.PI) : 0;

      const a = SHAPES[shapeIdx] ?? SHAPES[0];
      const b = SHAPES[nextIdx] ?? SHAPES[0];

      const isLight =
        typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light';
      const structColor = isLight ? '#C8D4D8' : '#36464C';
      const orbitColor = isLight ? 'rgba(18, 32, 38, 0.25)' : 'rgba(54, 70, 76, 0.9)';
      const accentEdgeColor = isLight ? '#3A5A00' : '#E0FF91';
      const nodeFillColor = isLight ? '#122026' : '#E0FF91';

      // Ambient satellite squares (non-compact only)
      if (!compact) {
        ctx.fillStyle = structColor;
        ctx.fillRect(16, 30, 3.5, 3.5);
        ctx.fillRect(160, 36, 3.5, 3.5);
        ctx.fillRect(152, 146, 3.5, 3.5);
        ctx.fillRect(22, 140, 3.5, 3.5);
      }

      // Faint dashed outer orbit circle (slow subtle rotation)
      ctx.save();
      ctx.translate(CX, CY);
      if (!prefersReduced) ctx.rotate(elapsed / 24000);
      ctx.beginPath();
      ctx.arc(0, 0, compact ? 80 : 78, 0, Math.PI * 2);
      ctx.strokeStyle = orbitColor;
      ctx.lineWidth = compact ? 1.4 : 1.1;
      ctx.setLineDash([3, 6]);
      ctx.stroke();
      ctx.restore();

      // Interpolate 16 vertices with visible mid-morph radial deform + twist swirl
      const pts: Point[] = [];
      for (let i = 0; i < 16; i++) {
        const vx = a.vertices[i].x + (b.vertices[i].x - a.vertices[i].x) * t;
        const vy = a.vertices[i].y + (b.vertices[i].y - a.vertices[i].y) * t;

        if (swirl > 0.001) {
          const dx = vx - CX;
          const dy = vy - CY;
          const radial = 1 + swirl * (i % 2 === 0 ? 0.22 : -0.16);
          const angle = swirl * (i < 12 ? 0.48 : -0.62);
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          pts.push({
            x: CX + (dx * cos - dy * sin) * radial,
            y: CY + (dx * sin + dy * cos) * radial,
          });
        } else {
          pts.push({ x: vx, y: vy });
        }
      }

      // Gentle vertical floating bob (+/- 5px desktop, +/- 2.5px compact)
      const bobY = prefersReduced ? 0 : Math.sin(elapsed / 900) * (compact ? 2.5 : 5);
      ctx.save();
      ctx.translate(0, bobY);

      // Draw structural edges cross-faded cleanly across morph
      const drawEdgeSet = (
        edges: Array<[number, number]>,
        color: string,
        width: number,
        alpha: number,
        dashed: boolean,
        dashOffset: number
      ) => {
        if (alpha <= 0.02) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        if (dashed) {
          ctx.setLineDash([4, 4]);
          ctx.lineDashOffset = dashOffset;
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        for (let i = 0; i < edges.length; i++) {
          const [u, v] = edges[i];
          ctx.moveTo(pts[u].x, pts[u].y);
          ctx.lineTo(pts[v].x, pts[v].y);
        }
        ctx.stroke();
        ctx.restore();
      };

      const baseW = compact ? 1.9 : 1.25;
      const limeW = compact ? 2.2 : 1.65;
      const dashOffset = -(elapsed / 42);

      if (isMorphing) {
        drawEdgeSet(a.edges, structColor, baseW, 1 - t, false, 0);
        drawEdgeSet(b.edges, structColor, baseW, t, false, 0);
        drawEdgeSet(a.limeEdges, accentEdgeColor, limeW, (1 - t) * 0.95, true, dashOffset);
        drawEdgeSet(b.limeEdges, accentEdgeColor, limeW, t * 0.95, true, dashOffset);
      } else {
        drawEdgeSet(a.edges, structColor, baseW, 1, false, 0);
        drawEdgeSet(a.limeEdges, accentEdgeColor, limeW, 0.92, true, dashOffset);
      }

      // Crisp pulsing square vertex nodes
      ctx.fillStyle = nodeFillColor;
      for (let i = 0; i < 16; i++) {
        const baseSize = a.nodeSizes[i] + (b.nodeSizes[i] - a.nodeSizes[i]) * t;
        const pulse = prefersReduced
          ? 1
          : 0.92 + 0.24 * Math.sin(elapsed / 420 + i * 0.72);
        const s = compact ? Math.max(2.6, baseSize * 0.78 * pulse) : baseSize * pulse;
        ctx.globalAlpha = prefersReduced
          ? 1
          : 0.78 + 0.22 * Math.sin(elapsed / 520 + i * 0.9);
        ctx.fillRect(pts[i].x - s / 2, pts[i].y - s / 2, s, s);
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      if (!active) return;
      if (startTime === null) startTime = now;
      drawFrame(now - startTime);
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    drawFrame(0);
    if (!prefersReduced) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      active = false;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size, compact]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${size}px`, height: `${size}px`, display: 'block' }}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    />
  );
}
