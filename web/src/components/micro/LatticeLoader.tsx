/**
 * Feature: Geometric 3x3 Lattice Loader (`components/micro/LatticeLoader.tsx`)
 * Inspired by `reactbits.dev/micro/lattice-loader`.
 */
interface LatticeLoaderProps {
  active?: boolean;
  size?: number;
  className?: string;
}

const DELAYS = [0, 0.14, 0.28, 0.14, 0.28, 0.42, 0.28, 0.42, 0.56];

export function LatticeLoader({ active = true, size = 14, className = '' }: LatticeLoaderProps) {
  const gap = Math.max(1.5, size * 0.12);
  const cell = (size - gap * 2) / 3;
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 grid-cols-3 ${className}`}
      style={{ width: size, height: size, gap }}
    >
      {DELAYS.map((delay, i) => (
        <span
          key={i}
          className={`rounded-[2px] bg-current ${active ? 'munim-lattice-cell' : 'opacity-70'}`}
          style={{
            width: cell,
            height: cell,
            animationDelay: active ? `${delay}s` : undefined,
          }}
        />
      ))}
    </span>
  );
}
