export function ResenhometroLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="resenhometro-grad" x1="12" y1="21" x2="12" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EF4444" />
        </linearGradient>
      </defs>
      {/* Corpo externo do termômetro */}
      <path
        d="M14 14.76V4.5a2.5 2.5 0 0 0-5 0v10.26a4.5 4.5 0 1 0 5 0Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Mercúrio da resenha subindo */}
      <circle cx="11.5" cy="17.5" r="2.1" fill="url(#resenhometro-grad)" />
      <rect x="10.4" y="7.2" width="2.2" height="9.2" rx="1.1" fill="url(#resenhometro-grad)" />
      {/* Marcações de escala laterais */}
      <path
        d="M17 6.5h2M17 9.5h1.5M17 12.5h2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}
