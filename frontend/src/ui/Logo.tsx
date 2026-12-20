export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="db-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4E8CFF" />
          <stop offset="0.55" stopColor="#7A5CFF" />
          <stop offset="1" stopColor="#F2569B" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#db-logo-g)" />
      <path d="M32 11c7 9.5 13 16.6 13 24a13 13 0 0 1-26 0c0-7.4 6-14.5 13-24z" fill="#fff" opacity="0.95" />
      <rect x="25" y="33" width="14" height="3.6" rx="1.8" fill="#7A5CFF" />
      <rect x="25" y="40" width="9" height="3.6" rx="1.8" fill="#7A5CFF" opacity="0.7" />
    </svg>
  )
}
