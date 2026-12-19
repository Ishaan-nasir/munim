/**
 * Feature: 3D Perspective Acoustic Dot-Wave Canvas (`components/AcousticDotWave.tsx`)
 * Use Cases:
 * - Replaces the flat CSS halftone div beneath the Advisor input capsule with a smooth
 *   depth-projected particle horizon wave in Forest Ink, Luminous Emerald, and Brushed Brass.
 * - Rolls organically when idle, surges dynamically when thinking or live voice is active,
 *   and respects `prefers-reduced-motion` (renders a calm static arched horizon frame).
 */
import { useEffect, useRef } from 'react';

interface AcousticDotWaveProps {
  active?: boolean;
  audioLevel?: number;
  theme?: 'light' | 'dark';
  className?: string;
}

export function AcousticDotWave({
  active = false,
  audioLevel = 0,
  theme = 'light',
  className = '',
}: AcousticDotWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ active, audioLevel, theme, smoothAmp: 0 });
  stateRef.current.active = active;
  stateRef.current.audioLevel = audioLevel;
  stateRef.current.theme = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth || 390;
      height = parent.clientHeight || 200;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener('resize', resize);

    const COLS = width < 520 ? 32 : 46;
    const ROWS = 13;

    const renderFrame = (timeMs: number) => {
      ctx.clearRect(0, 0, width, height);

      const { active: isLive, audioLevel: level, theme: curTheme } = stateRef.current;
      const isDark = curTheme === 'dark';
      const targetAmp = isLive ? 1 + Math.min(1.6, level * 2.8) : 0.34;
      stateRef.current.smoothAmp += (targetAmp - stateRef.current.smoothAmp) * 0.08;
      const amp = stateRef.current.smoothAmp;

      // Subtle atmospheric emerald glow rising from behind the center horizon
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.98,
        12,
        width * 0.5,
        height * 0.88,
        Math.max(width * 0.44, 210),
      );
      glow.addColorStop(
        0,
        isDark
          ? isLive
            ? 'rgba(74, 222, 128, 0.22)'
            : 'rgba(200, 240, 94, 0.12)'
          : isLive
            ? 'rgba(21, 128, 61, 0.22)'
            : 'rgba(20, 83, 45, 0.13)',
      );
      glow.addColorStop(
        0.5,
        isDark ? 'rgba(22, 163, 74, 0.08)' : isLive ? 'rgba(201, 165, 92, 0.09)' : 'rgba(201, 165, 92, 0.04)',
      );
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      const speed = isLive ? 0.036 : 0.011;
      if (!reduceMotion) {
        phase = timeMs * 0.001 * (isLive ? 2.6 : 0.85);
      } else {
        phase = 0.8;
      }

      // Draw far-to-near rows for crisp depth layering
      for (let r = ROWS - 1; r >= 0; r -= 1) {
        const depth = r / (ROWS - 1); // 0 = nearest front, 1 = farthest back
        const perspective = 1 - depth * 0.46;
        const rowSpreadX = width * (0.98 + depth * 0.22);
        const baseY = height * (0.96 - depth * 0.54);

        for (let c = 0; c < COLS; c += 1) {
          const u = c / (COLS - 1) - 0.5; // -0.5 .. 0.5
          const edgeFade = Math.max(0, 1 - Math.pow(Math.abs(u * 2.08), 2.15));
          if (edgeFade < 0.04) continue;

          // Center arched mound silhouette + dual rolling acoustic harmonics
          const archLift = Math.cos(u * Math.PI) * 32 * (1 - depth * 0.35);
          const wave1 = Math.sin(u * 10.5 - phase * 1.4 + r * 0.52) * 14 * amp;
          const wave2 = Math.cos(u * 5.2 + phase * 0.9 - r * 0.34) * 9 * amp;
          const centerPeak = Math.exp(-Math.pow(u * 4.2, 2)) * (wave1 * 0.55 + (isLive ? 14 * amp : 4));

          const x = width * 0.5 + u * rowSpreadX * perspective;
          const y = baseY - (archLift + (wave1 + wave2) * edgeFade + centerPeak) * perspective;

          const crest = Math.max(0, Math.min(1, ((archLift + wave1 + wave2) / 56 + 0.35) * edgeFade));
          const radius = Math.max(0.8, (1.1 + (1 - depth) * 2.1 + crest * 0.9) * (isLive ? 1.08 : 1));
          const alpha = Math.max(
            0,
            Math.min(0.92, (0.18 + (1 - depth) * 0.58 + crest * 0.26) * edgeFade * (isLive ? 1.06 : 0.88)),
          );

          // Color harmony: Light uses Forest/Emerald/Brass; Dark glows in Emerald/Lime/Pearl
          let red = 15;
          let green = 51;
          let blue = 33;
          if (isDark) {
            if (crest > 0.68 && Math.abs(u) < 0.28 && r < 8) {
              red = 200;
              green = 240;
              blue = 94;
            } else {
              const gMix = Math.min(1, crest * 0.9 + (1 - depth) * 0.25);
              red = Math.round(22 + (74 - 22) * gMix);
              green = Math.round(101 + (222 - 101) * gMix);
              blue = Math.round(52 + (128 - 52) * gMix);
            }
          } else if (crest > 0.72 && Math.abs(u) < 0.22 && r < 7) {
            red = Math.round(15 + (201 - 15) * (isLive ? 0.82 : 0.52));
            green = Math.round(51 + (165 - 51) * (isLive ? 0.82 : 0.52));
            blue = Math.round(33 + (92 - 33) * (isLive ? 0.82 : 0.52));
          } else {
            const emeraldMix = Math.min(1, crest * 0.85 + (1 - depth) * 0.2);
            red = Math.round(15 + (27 - 15) * emeraldMix);
            green = Math.round(51 + (138 - 51) * emeraldMix);
            blue = Math.round(33 + (78 - 33) * emeraldMix);
          }

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      if (!reduceMotion) {
        void speed;
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ro?.disconnect();
    };
  }, []);

  return (
    <div className={`pointer-events-none relative w-full overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
    </div>
  );
}
