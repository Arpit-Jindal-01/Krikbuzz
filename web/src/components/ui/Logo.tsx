import { cn } from '../../lib/cn';

/** Cricket ball with an orbit ring ("planet"), as in the mockup. */
export function BallMark({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="bm-g" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#f4ff9a" />
          <stop offset="0.5" stopColor="#c9ee55" />
          <stop offset="1" stopColor="#e39a16" />
        </radialGradient>
        <linearGradient id="bm-r" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffb02e" />
          <stop offset="1" stopColor="#d9f56a" />
        </linearGradient>
      </defs>
      <ellipse cx="36" cy="38" rx="33" ry="10" transform="rotate(-18 36 38)" stroke="url(#bm-r)" strokeWidth="3" opacity=".9" />
      <circle cx="36" cy="36" r="20" fill="url(#bm-g)" />
      <path d="M23 21c9 6 10 22 2 32" stroke="#6b4a00" strokeOpacity=".55" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M49 21c-9 6-10 22-2 32" stroke="#6b4a00" strokeOpacity=".55" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M26 20c7 5 9 20 1 32M46 20c-7 5-9 20-1 32" stroke="#6b4a00" strokeOpacity=".3" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="1 4" />
      <path d="M5.2 40.6c8.4 6.6 26.5 6.7 45.8-.2" stroke="url(#bm-r)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LivePill({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md bg-lime px-2 py-[2px] font-heading text-[10px] font-bold tracking-[0.14em] text-[#1a1033]',
        className,
      )}
    >
      LIVE
    </span>
  );
}

export function Logo({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: [34, 'text-xl'], md: [52, 'text-3xl'], lg: [84, 'text-[34px]'] }[size] as [number, string];
  return (
    <div className={cn('flex flex-col items-center gap-1', className)}>
      <BallMark size={s[0]} />
      <div className={cn('font-heading font-bold leading-none tracking-tight text-ink', s[1])}>KRIKBUZZ</div>
      <LivePill />
    </div>
  );
}
