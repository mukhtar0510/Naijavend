// One icon set for the whole console: 1.7px stroke, 17px box, currentColor.
// Deliberately no emoji and no mixed icon families.
export function Svg({ children, size = 17 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const IconOrders = () => (
  <Svg>
    <path d="M4 7.5h16v12H4zM4 7.5 6.5 3h11L20 7.5" />
    <path d="M9 12h6" />
  </Svg>
);

export const IconDispute = () => (
  <Svg>
    <path d="M12 3 3.5 20h17L12 3Z" />
    <path d="M12 9v4.5M12 16.8v.2" />
  </Svg>
);

export const IconCard = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2.2" />
    <path d="M3 10h18M7 15h3" />
  </Svg>
);

export const IconShield = () => (
  <Svg>
    <path d="M12 3 4.5 6v6c0 4.4 3.1 7.7 7.5 9 4.4-1.3 7.5-4.6 7.5-9V6L12 3Z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </Svg>
);

export const IconRefresh = () => (
  <Svg size={15}>
    <path d="M20.5 12a8.5 8.5 0 1 1-2.4-6M20.5 4v5h-5" />
  </Svg>
);

export const IconExternal = () => (
  <Svg size={14}>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 14v5H5V6h5" />
  </Svg>
);
