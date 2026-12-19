/**
 * Feature: Action-Reactive Wrapper for Verbatim ReactBits WebGL2 Antigravity
 * (`components/micro/AntigravityField.tsx`)
 * Uses the exact `reactbits.dev/backgrounds/antigravity` radial capsule-ring shader in Munim's
 * palette with `interactive={false}` (not cursor-jittery) and smooth action pulses whenever
 * `pulseKey` increments (tapping a tile/suggestion, sending a prompt, starting voice/dictation).
 */
import { useEffect, useState } from 'react';
import type { MunimTheme } from '../../lib/theme';
import RBAntigravity from '../reactbits/Antigravity';

interface AntigravityFieldProps {
  theme?: MunimTheme;
  active?: boolean;
  pulseKey?: number;
  className?: string;
}

export function AntigravityField({
  theme = 'light',
  active = false,
  pulseKey = 0,
  className = '',
}: AntigravityFieldProps) {
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    if (pulseKey <= 0) return;
    setPulsing(true);
    const id = window.setTimeout(() => setPulsing(false), 1450);
    return () => window.clearTimeout(id);
  }, [pulseKey]);

  const energized = active || pulsing;
  const isDark = theme === 'dark';

  return (
    <div
      className={`pointer-events-none relative w-full overflow-hidden transition-opacity duration-500 ${className}`}
      style={{ opacity: energized ? (isDark ? 0.96 : 0.82) : isDark ? 0.68 : 0.56 }}
    >
      <RBAntigravity
        colors={isDark ? ['#6EE7B7', '#16A34A', '#D6B97B'] : ['#0F3321', '#15803D', '#C9A55C']}
        colorMode="flow"
        count={650}
        magnetRadius={energized ? 20 : 16}
        ringRadius={energized ? 19 : 15}
        particleSize={energized ? 1.18 : 0.98}
        autoAnimate
        clickRipple={false}
        clickBurst={false}
        interactive={false}
        intro
        lightMode={!isDark}
        colorSpeed={energized ? 0.14 : 0.05}
        particleShape="capsule"
        particleVariance={0.3}
        fieldMode="repel"
        fieldStrength={10}
        waveAmplitude={energized ? 2.6 : 0.95}
        waveCount={3}
        waveSpeed={energized ? 0.85 : 0.36}
        rotationSpeed={energized ? 0.08 : 0}
        pulseSpeed={energized ? 5.2 : 2.1}
        depthFactor={0.25}
        ambient={0.14}
        lerpSpeed={0.06}
        opacity={1}
      />
    </div>
  );
}
