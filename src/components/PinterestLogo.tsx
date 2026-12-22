interface PinterestLogoProps {
  size?: number;
  className?: string;
}

export function PinterestLogo({ size = 28, className = '' }: PinterestLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="28" height="28" rx="9" fill="#111111" />
      <rect x="6" y="6" width="7" height="10" rx="2.2" fill="#FFFFFF" />
      <rect x="15" y="6" width="7" height="6" rx="2.2" fill="#E60023" />
      <rect x="15" y="14" width="7" height="8" rx="2.2" fill="#FFFFFF" fillOpacity="0.9" />
      <rect x="6" y="18" width="7" height="4" rx="1.8" fill="#FFFFFF" fillOpacity="0.55" />
    </svg>
  );
}
