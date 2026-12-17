interface IconProps {
  className?: string;
  filled?: boolean;
}

export function FliminiMark({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7.5"
        fill="#17171C"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1"
      />
      <g transform="rotate(-15 16 17)">
        <rect
          x="4.5"
          y="12.5"
          width="23"
          height="9.5"
          rx="1.5"
          fill="rgba(232,168,73,0.22)"
          stroke="rgba(247,201,120,0.65)"
          strokeWidth="0.9"
        />
        <g fill="#0E0E12">
          <rect x="6.5" y="13.6" width="2" height="1.2" rx="0.3" />
          <rect x="10.5" y="13.6" width="2" height="1.2" rx="0.3" />
          <rect x="19.5" y="13.6" width="2" height="1.2" rx="0.3" />
          <rect x="23.5" y="13.6" width="2" height="1.2" rx="0.3" />
          <rect x="6.5" y="19.7" width="2" height="1.2" rx="0.3" />
          <rect x="10.5" y="19.7" width="2" height="1.2" rx="0.3" />
          <rect x="19.5" y="19.7" width="2" height="1.2" rx="0.3" />
          <rect x="23.5" y="19.7" width="2" height="1.2" rx="0.3" />
        </g>
      </g>
      <g stroke="#F2F2F7" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
        <line x1="16.8" y1="15.2" x2="11.8" y2="22.8" />
        <line x1="16.8" y1="15.2" x2="19.5" y2="24.2" />
        <line x1="16.8" y1="15.2" x2="13.8" y2="10.2" />
        <line x1="16.8" y1="15.2" x2="21.5" y2="11.6" />
        <circle cx="12.6" cy="8.4" r="2.2" fill="#17171C" />
        <circle cx="23.2" cy="10.6" r="2.2" fill="#17171C" />
      </g>
      <circle cx="16.8" cy="15.2" r="1.15" fill="#E8A849" />
    </svg>
  );
}

export function FlagPickIcon({ className = "h-3.5 w-3.5", filled = false }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path d="M3.5 2.5V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path
        d="M3.5 3.2H12.5L10.6 6.1L12.5 9H3.5"
        fill={filled ? "currentColor" : "none"}
        fillOpacity={filled ? 0.28 : 0}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlagRejectIcon({ className = "h-3.5 w-3.5", filled = false }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path d="M3.5 2.5V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path
        d="M3.5 3.2H12.5V9H3.5"
        fill={filled ? "currentColor" : "none"}
        fillOpacity={filled ? 0.25 : 0}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 4.8L9.6 7.5M9.6 4.8L6.4 7.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FilmCanisterIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="3.5" width="7.2" height="10.5" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M5.2 2H8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <path
        d="M10.2 5.2H13.2L12.2 7.5L13.2 9.8H10.2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M5.4 6.5V11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

export function LightboxCompareIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <rect x="1.8" y="2.8" width="5.4" height="10.4" rx="1.3" stroke="currentColor" strokeWidth="1.35" />
      <rect x="8.8" y="2.8" width="5.4" height="10.4" rx="1.3" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

export function ApertureAutoIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M9.6 2.3L6.2 8.2M13.2 5.2H6.6M12.6 11.4L9.2 5.6M6.4 13.7L9.8 7.8M2.8 10.8H9.4M3.4 4.6L6.8 10.4"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  );
}
