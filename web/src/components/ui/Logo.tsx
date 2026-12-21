import { cn } from '../../lib/cn';

/** Cricket ball in motion: brand ball, seam stitches, speed streaks. */
export function BallMark({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="bm-g" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#E4FF9C" />
          <stop offset="0.55" stopColor="#C7F36B" />
          <stop offset="1" stopColor="#8FC22E" />
        </radialGradient>
      </defs>
      <path d="M3 41h14M7 48h13M1 34h11" stroke="#C7F36B" strokeOpacity=".55" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="39" cy="29" r="20" fill="url(#bm-g)" />
      <path d="M26 15c9 5 10 20 3 31" stroke="#0B1420" strokeOpacity=".75" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 13c8 5 10 22 1 34" stroke="#0B1420" strokeOpacity=".4" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="1 4" />
      <path d="M52 16c-9 5-10 20-3 31" stroke="#0B1420" strokeOpacity=".75" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function LivePill({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md bg-[#e5384b] px-2 py-[2px] font-heading text-[10px] font-bold tracking-[0.14em] text-white',
        className,
      )}
    >
      LIVE
    </span>
  );
}

export function Logo({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = { sm: [34, 'text-xl'], md: [52, 'text-3xl'], lg: [72, 'text-4xl'] }[size] as [number, string];
  return (
    <div className={cn('flex flex-col items-center gap-1', className)}>
      <BallMark size={s[0]} />
      <div className={cn('font-heading font-bold leading-none tracking-tight text-ink', s[1])}>KRIKBUZZ</div>
      <LivePill />
    </div>
  );
}
