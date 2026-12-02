// The assistant's own mark: a rounded chat tile in the brand blue carrying a
// single four-point star in brand gold, with a speech tail. Deliberately not
// the generic three-star "sparkles" icon so the floating AI launcher reads as
// its own product rather than a decoration. Colours are fixed so the tile looks
// the same in light and dark mode.
export function AiMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-hidden
      focusable="false"
      className={className}
    >
      <defs>
        <linearGradient id="ai-mark-tile" gradientUnits="userSpaceOnUse" x1="4" y1="4" x2="26" y2="64">
          <stop offset="0" stopColor="#3B7BFF" />
          <stop offset="1" stopColor="#0A2A6E" />
        </linearGradient>
        <linearGradient id="ai-mark-star" gradientUnits="userSpaceOnUse" x1="14" y1="14" x2="46" y2="46">
          <stop offset="0" stopColor="#FFDE73" />
          <stop offset="1" stopColor="#FFB100" />
        </linearGradient>
      </defs>
      {/* Chat tile */}
      <rect x="4" y="4" width="56" height="48" rx="13" fill="url(#ai-mark-tile)" />
      {/* Speech tail, bottom-left */}
      <path d="M15 45v13.4a2.8 2.8 0 0 0 4.6 2L32 45Z" fill="url(#ai-mark-tile)" />
      {/* Four-point star */}
      <path
        d="M31 14c1.9 9.6 5.8 13.5 15.4 15.4C36.8 31.3 32.9 35.2 31 44.8c-1.9-9.6-5.8-13.5-15.4-15.4C25.2 27.5 29.1 23.6 31 14Z"
        fill="url(#ai-mark-star)"
      />
      <circle cx="46" cy="20.5" r="3.2" fill="#FFDE73" />
    </svg>
  );
}
