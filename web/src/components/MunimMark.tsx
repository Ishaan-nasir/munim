/**
 * Feature: Munim Ledger-Shield "M" Brand Mark (`components/MunimMark.tsx`)
 * Sculptural geometric "M" monogram with brass verification spine & keystone node (`brand/mark.svg`).
 */
export function MunimMark({
  size = 28,
  variant = 'forest',
  className = '',
}: {
  size?: number;
  variant?: 'forest' | 'ivory';
  className?: string;
}) {
  const isIvory = variant === 'ivory';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      role="img"
      aria-label="Munim"
      fill="none"
      className={className}
    >
      <rect width="128" height="128" rx="30" fill={isIvory ? '#F5EFE6' : '#0F3321'} />
      <rect
        x="7.5"
        y="7.5"
        width="113"
        height="113"
        rx="23.5"
        stroke="#C9A55C"
        strokeOpacity={isIvory ? '0.45' : '0.32'}
        strokeWidth="1.5"
      />
      <path
        d="M27 94V39.5C27 36.4 30.8 34.9 33 37.1L64 68.5L95 37.1C97.2 34.9 101 36.4 101 39.5V94"
        stroke={isIvory ? '#0F3321' : '#F5EFE6'}
        strokeWidth="13.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M64 70V95" stroke="#C9A55C" strokeWidth="6.5" strokeLinecap="round" />
      <circle cx="64" cy="33" r="6.5" fill="#C9A55C" />
    </svg>
  );
}
