import "./BrandLogo.css";

export default function BrandLogo({ className = "", markOnly = false }) {
  return <span className={`superhype-brand ${className}`.trim()} aria-label="SuperHype">
    <svg className="superhype-brand-mark" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="superhype-mark-gradient" x1="5" y1="4" x2="44" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B5CF6" />
          <stop offset=".55" stopColor="#6366F1" />
          <stop offset="1" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="15" fill="url(#superhype-mark-gradient)" />
      <path d="M28.9 8.5 15.2 25.1h9.1l-4 14.4 13.6-18h-9l4-13Z" fill="#fff" />
      <path d="m35.9 8.8.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9.9-2.5Z" fill="#FFE6A6" />
    </svg>
    {!markOnly && <span className="superhype-brand-word"><span>Super</span><b>Hype</b></span>}
  </span>;
}
