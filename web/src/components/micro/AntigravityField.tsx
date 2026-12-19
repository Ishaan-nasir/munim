/**
 * Feature: Non-Reactive Antigravity Floating Particle Field (`components/micro/AntigravityField.tsx`)
 * Inspired by `reactbits.dev/backgrounds/antigravity` — calm weightless orbital capsule/dot drift
 * spread gently across the lower canvas area, zero cursor-chasing jitter.
 */
import { useEffect, useRef } from 'react';
import type { MunimTheme } from '../../lib/theme';

interface AntigravityFieldProps {
  theme?: MunimTheme;
  active?: boolean;
  className?: string;
}

interface Particle {
  xFrac: number;
  yFrac: number;
  radius: number;
  angle: number;
  speed: number;
  orbitX: number;
  orbitY: number;
  depth: number;
  tint: 'emerald' | 'sage' | 'brass';
  capsule: boolean;
}

function buildParticles(count: number): Particle[] {
  const out: Particle[] = [];
  for (let i = 0; i < count; i += 1) {
    // Deterministic seeded distribution so motion looks organic & balanced on every load
    const s1 = Math.sin(i * 12.9898) * 43758.5453;
    const s2 = Math.sin(i * 78.233) * 43758.5453;
    const s3 = Math.sin(i * 39.425) * 43758.5453;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);
    const tintRoll = i % 7 === 0 ? 'brass' : i % 3 === 0 ? 'sage' : 'emerald';
    out.push({
      xFrac: 0.04 + r1 * 0.92,
      yFrac: 0.18 + Math.pow(r2, 0.72) * 0.78, // Softly denser in lower half
      radius: 1.4 + r3 * 2.6,
      angle: r1 * Math.PI * 2,
      speed: 0.25 + r3 * 0.45,
      orbitX: 12 + r2 * 22,
      orbitY: 8 + r1 * 18,
      depth: 0.45 + r3 * 0.55,
      tint: tintRoll,
      capsule: i % 4 === 0,
    });
  }
  return out;
}

export function AntigravityField({
  theme = 'light',
  active = false,
  className = '',
}: AntigravityFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const metaRef = useRef({ theme, active });
  metaRef.current.theme = theme;
  metaRef.current.active = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let rafId = 0;
    const particles = buildParticles(58);

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth || 390;
      height = parent.clientHeight || 280;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener('resize', resize);

    const draw = (timeMs: number) => {
      ctx.clearRect(0, 0, width, height);
      const isDark = metaRef.current.theme === 'dark';
      const speedMul = metaRef.current.active ? 1.8 : 0.72;
      const t = reduceMotion ? 1.2 : timeMs * 0.001 * speedMul;

      // Soft bottom atmospheric haze
      const haze = ctx.createRadialGradient(
        width * 0.5,
        height * 1.05,
        24,
        width * 0.5,
        height * 0.82,
        Math.max(width * 0.58, 260),
      );
      haze.addColorStop(
        0,
        isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(20, 83, 45, 0.09)',
      );
      haze.addColorStop(
        0.55,
        isDark ? 'rgba(214, 185, 123, 0.04)' : 'rgba(201, 165, 92, 0.03)',
      );
      haze.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, height);

      for (const p of particles) {
        const ang = p.angle + t * p.speed;
        const x = p.xFrac * width + Math.cos(ang) * p.orbitX;
        const y = p.yFrac * height + Math.sin(ang * 0.82) * p.orbitY;
        const fadeVertical = Math.max(0, Math.min(1, (y - height * 0.06) / (height * 0.42)));
        const alpha = (isDark ? 0.42 : 0.36) * p.depth * fadeVertical;
        if (alpha <= 0.02) continue;

        let color = isDark ? `rgba(110, 231, 183, ${alpha.toFixed(3)})` : `rgba(20, 83, 45, ${alpha.toFixed(3)})`;
        if (p.tint === 'sage') {
          color = isDark
            ? `rgba(167, 243, 208, ${(alpha * 0.72).toFixed(3)})`
            : `rgba(45, 134, 83, ${(alpha * 0.72).toFixed(3)})`;
        } else if (p.tint === 'brass') {
          color = isDark
            ? `rgba(214, 185, 123, ${(alpha * 0.78).toFixed(3)})`
            : `rgba(181, 138, 60, ${(alpha * 0.65).toFixed(3)})`;
        }

        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = color;
        if (p.capsule) {
          ctx.rotate(ang * 0.35);
          const w = p.radius * 2.6;
          const h = p.radius * 1.1;
          ctx.beginPath();
          ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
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
