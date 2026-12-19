/**
 * Feature: Concentric Oval Prismatic Dot Halo around the Floating Typing Bar
 * (`components/micro/AntigravityField.tsx`)
 * Renders crisp HiDPI concentric elliptical rings of fine tapered dots radiating tightly
 * around all 4 sides (top, right, bottom, left) of the typing bar pill.
 * Non-reactive to pointer/touch hover; gently breathes and pulses outward on user actions.
 */
import { useEffect, useRef } from 'react';
import type { MunimTheme } from '../../lib/theme';

interface AntigravityFieldProps {
  theme?: MunimTheme;
  active?: boolean;
  pulseKey?: number;
  className?: string;
}

type RGB = [number, number, number];

const LIGHT_STOPS: RGB[] = [
  [59, 91, 219],   // indigo-blue #3B5BDB
  [184, 50, 128],  // violet-rose #B83280
  [224, 49, 49],   // coral       #E03131
  [217, 119, 6],   // warm amber  #D97706
  [21, 128, 61],   // emerald     #15803D
];

const DARK_STOPS: RGB[] = [
  [96, 165, 250],  // sapphire    #60A5FA
  [244, 114, 182], // rose        #F472B6
  [251, 113, 133], // coral       #FB7185
  [251, 191, 36],  // champagne   #FBBF24
  [110, 231, 183], // sage        #6EE7B7
];

function sampleSpectrum(t: number, stops: RGB[]): RGB {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = stops[idx]!;
  const b = stops[idx + 1]!;
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function AntigravityField({
  theme = 'light',
  active = false,
  pulseKey = 0,
  className = '',
}: AntigravityFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseStartRef = useRef<number>(0);
  const activeRef = useRef(active);
  const isDarkRef = useRef(theme === 'dark');

  activeRef.current = active;
  isDarkRef.current = theme === 'dark';

  useEffect(() => {
    if (pulseKey > 0) {
      pulseStartRef.current = performance.now();
    }
  }, [pulseKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (now: number) => {
      if (width <= 0 || height <= 0) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      const isDark = isDarkRef.current;
      const isEnergized = activeRef.current;
      const stops = isDark ? DARK_STOPS : LIGHT_STOPS;
      const reduced = motionQuery.matches;
      const t = reduced ? 0 : now * 0.001;

      // Action-triggered outward ripple wave (1.35s decay)
      const pulseAge = pulseStartRef.current > 0 ? (now - pulseStartRef.current) / 1000 : 99;
      const pulseActive = pulseAge >= 0 && pulseAge < 1.35 && !reduced;
      const pulseFront = pulseActive ? pulseAge * 1.15 : -1;

      // Typing bar sits slightly below vertical center (top padding ~66px, bottom padding ~36px)
      const cx = width * 0.5;
      const cy = height * 0.5 + 14;

      // Inner pill exclusion zone matched roughly to the floating typing bar pill
      const innerRx = Math.max(115, width * 0.44);
      const innerRy = 26;

      // Outer oval span wrapping above, below, and gently past left/right edges (airy, less cluttered)
      const maxExpandX = Math.min(22, width * 0.055);
      const maxExpandY = Math.min(54, height * 0.36);

      const ringCount = 8;
      for (let r = 0; r < ringCount; r += 1) {
        const ringProgress = r / (ringCount - 1); // 0 = closest to pill, 1 = outer edge
        const baseScale = ringProgress;

        // Subtle calm breathing wave + energetic shift while thinking/live
        const breathe = reduced
          ? 0
          : Math.sin(t * (isEnergized ? 2.4 : 1.05) - ringProgress * 3.1) *
            (isEnergized ? 0.045 : 0.02);

        const rx = innerRx + (maxExpandX * (baseScale + breathe)) * 1.15;
        const ry = innerRy + (maxExpandY * (baseScale + breathe)) * 1.02;

        // Airy evenly-spaced pinpoint dots along ellipse perimeter
        const approxPerimeter =
          Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
        const dotSpacing = 16.8 + ringProgress * 5.2;
        const dotCount = Math.max(28, Math.round(approxPerimeter / dotSpacing));

        // Outward pulse crest highlight
        let rippleBoost = 0;
        if (pulseActive) {
          const dist = Math.abs(ringProgress - pulseFront);
          rippleBoost = Math.max(0, 1 - dist / 0.24) * (1 - pulseAge / 1.35);
        }

        // Fine pinpoint dots tapering cleanly outward
        const baseRadius = (1.18 - ringProgress * 0.68) * (isEnergized ? 1.1 : 1) + rippleBoost * 0.6;
        const ringFade = Math.pow(1 - ringProgress, 1.15);
        const baseAlpha =
          (isDark ? 0.85 : 0.82) *
          ringFade *
          (isEnergized ? 1.1 : 1) +
          rippleBoost * 0.3;

        const angleOffset = (r % 2) * (Math.PI / dotCount) + (reduced ? 0 : t * (r % 2 === 0 ? 0.018 : -0.014));

        for (let i = 0; i < dotCount; i += 1) {
          const angle = (i / dotCount) * Math.PI * 2 + angleOffset;
          const x = cx + Math.cos(angle) * rx;
          const y = cy + Math.sin(angle) * ry;

          // Clean white halo margin around the rounded typing bar pill
          const nx = Math.abs(x - cx) - (innerRx - innerRy);
          const pillDist =
            Math.hypot(Math.max(nx, 0), y - cy) - innerRy;
          if (pillDist < 5.5) continue;

          // Gentle outer soft oval clip + bottom edge taper
          if (x < 2 || x > width - 2 || y < 2 || y > height - 2) continue;
          const bottomFade = y > height - 14 ? Math.max(0, (height - y) / 14) : 1;
          const topFade = y < 14 ? Math.max(0, y / 14) : 1;
          const alpha = Math.min(0.95, baseAlpha * bottomFade * topFade);
          if (alpha < 0.025) continue;

          // Horizontal prismatic spectrum with subtle organic drift
          const xNorm = Math.max(0, Math.min(1, x / width));
          const hueShift = reduced ? 0 : Math.sin(t * 0.35 + ringProgress * 1.4) * 0.04;
          const [rr, gg, bb] = sampleSpectrum(xNorm + hueShift, stops);

          ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.55, baseRadius), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    resize();
    drawFrame(performance.now());

    const ro = new ResizeObserver(() => {
      resize();
      if (motionQuery.matches) drawFrame(performance.now());
    });
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
