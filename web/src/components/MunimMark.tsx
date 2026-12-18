/**
 * Feature: Munim Open Ledger Mark (`components/MunimMark.tsx`)
 * Uses the archival open bahi-khata ledger + brass ribbon SVG from `brand/mark.svg`.
 */
export function MunimMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      role="img"
      aria-label="Munim"
      className={className}
    >
      <rect width="128" height="128" rx="30" fill="#14532D" />
      <path d="M18 30 C32 25 50 28 61 46 L61 100 C50 89 32 86 18 90 Z" fill="#F5EFE6" />
      <path d="M110 30 C96 25 78 28 67 46 L67 100 C78 89 96 86 110 90 Z" fill="#F5EFE6" />
      <g fill="none" stroke="#14532D" strokeWidth="2.6" strokeLinecap="round" opacity=".55">
        <path d="M27 52 C36 49 45 50 53 56M27 63 C36 60 45 61 53 67M27 74 C36 71 45 72 53 78" />
        <path d="M101 52 C92 49 83 50 75 56M101 63 C92 60 83 61 75 67M101 74 C92 71 83 72 75 78" />
      </g>
      <path d="M60 98 L60 118 L64 113.5 L68 118 L68 98 Z" fill="#C9A55C" />
    </svg>
  );
}
