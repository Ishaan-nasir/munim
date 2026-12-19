/**
 * Feature: Oval-Framed Action-Reactive Wrapper for Verbatim ReactBits WebGL2 Antigravity
 * (`components/micro/AntigravityField.tsx`)
 * Frames the exact `reactbits.dev/backgrounds/antigravity` radial capsule ring cleanly in an
 * oval orbit right around and above the floating chat typing bar.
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
      style={{
        opacity: energized ? 0.88 : isDark ? 0.76 : 0.66,
        maskImage: 'radial-gradient(ellipse 74% 62% at 50% 60%, black 38%, transparent 100%)',
        WebkitMaskImage: 'radial-gradient(ellipse 74% 62% at 50% 60%, black 38%, transparent 100%)',
      }}
    >
      <RBAntigravity
        colors={isDark ? ['#6EE7B7', '#16A34A', '#D6B97B'] : ['#0F3321', '#15803D', '#C9A55C']}
        colorMode="flow"
        count={700}
        magnetRadius={energized ? 16 : 14}
        ringRadius={energized ? 15 : 13}
        particleSize={energized ? 1.48 : 1.35}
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
        waveAmplitude={energized ? 2.4 : 1.05}
        waveCount={3}
        waveSpeed={energized ? 0.8 : 0.36}
        rotationSpeed={energized ? 0.08 : 0}
        pulseSpeed={energized ? 4.8 : 2.2}
        depthFactor={0.25}
        ambient={0.14}
        lerpSpeed={0.06}
        opacity={1}
      />
    </div>
  );
}
