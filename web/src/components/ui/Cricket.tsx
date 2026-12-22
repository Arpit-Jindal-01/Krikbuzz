import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { FLAGS, FLAG_H, FLAG_W } from './Flags';

export type BallKind = number | 'W' | 'Wd' | 'Nb' | 'B' | 'Lb';

export function BallChip({ value, size = 'md', highlight, className }: { value: BallKind; size?: 'sm' | 'md'; highlight?: boolean; className?: string }) {
  const v = value;
  const tone =
    v === 'W'
      ? 'bg-wicket text-white border-wicket'
      : v === 6
        ? 'bg-brand text-bg border-brand'
        : v === 4
          ? 'bg-[#4da3ff]/20 text-[#7cbcff] border-[#4da3ff]/60'
          : typeof v === 'string'
            ? 'bg-gold/10 text-gold border-gold/40'
            : 'bg-elevated text-ink border-line';
  return (
    <span
      className={cn(
        'num inline-grid shrink-0 place-items-center rounded-lg border font-bold',
        size === 'md' ? 'size-8 text-[13px]' : 'size-6 text-[11px]',
        tone,
        highlight && 'ring-2 ring-brand/60 ring-offset-2 ring-offset-bg',
        className,
      )}
      aria-label={v === 'W' ? 'wicket' : typeof v === 'number' ? (v === 1 ? '1 run' : `${v} runs`) : String(v)}
    >
      {v === 0 ? '•' : v}
    </span>
  );
}

const AVATAR_COLORS: [string, string][] = [
  ['#6C3FF5', '#B48CFF'], ['#8B5CF6', '#2F7BFF'], ['#F5A623', '#F05B66'],
  ['#E8478B', '#8B5CF6'], ['#2F7BFF', '#35C982'], ['#F3C969', '#F5A623'],
];

export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = AVATAR_COLORS[h % AVATAR_COLORS.length];
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
  return (
    <span
      aria-hidden="true"
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-heading font-bold text-bg', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${a}, ${b})` }}
    >
      {initials}
    </span>
  );
}

function inkOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#17132B' : '#FFFFFF';
}

export function TeamCrest({ short, color, size = 40, className }: { short: string; color: string; size?: number; className?: string }) {
  const id = `tc-${short}`;
  const flag = FLAGS[short];
  if (flag) {
    // The whole flag, true proportions, sitting inside the disc (nothing cropped by the circle).
    const k = 0.8 * 48 / FLAG_W;
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${short} flag`} className={className}>
        <defs><clipPath id={`${id}-c`}><rect width={FLAG_W} height={FLAG_H} rx="3" /></clipPath></defs>
        <circle cx="24" cy="24" r="23" fill="#1b2735" stroke="#fff" strokeOpacity=".22" strokeWidth="1" />
        <g transform={`translate(${(48 - FLAG_W * k) / 2} ${(48 - FLAG_H * k) / 2}) scale(${k})`}>
          <g clipPath={`url(#${id}-c)`}>{flag}</g>
          <rect width={FLAG_W} height={FLAG_H} rx="3" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="1.2" />
        </g>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${short} crest`} className={className}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={color} />
          <stop offset="1" stopColor={color} stopOpacity=".55" />
        </linearGradient>
      </defs>
      <path d="M24 2 43 8v14c0 12-8 20-19 24C13 42 5 34 5 22V8L24 2Z" fill={`url(#${id})`} />
      <path d="M24 2 43 8v14c0 12-8 20-19 24C13 42 5 34 5 22V8L24 2Z" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.5" />
      <text x="24" y="29" textAnchor="middle" fontFamily="Space Grotesk Variable, sans-serif" fontWeight="700" fontSize="14" fill={inkOn(color)}>
        {short}
      </text>
    </svg>
  );
}

export function CountdownRing({ remainingMs, totalMs, size = 64, children }: { remainingMs: number; totalMs: number; size?: number; children?: React.ReactNode }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, totalMs > 0 ? remainingMs / totalMs : 0));
  const low = remainingMs < 5000;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-elevated)" strokeWidth="4" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="4" strokeLinecap="round"
          stroke={low ? 'var(--color-wicket)' : 'var(--color-brand)'}
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 1s linear, stroke 300ms' }}
        />
      </svg>
      <div className="num absolute text-sm font-bold">{children}</div>
    </div>
  );
}

/** Digits roll vertically when the value changes; only the digits that changed flash lime. The true value is always in the DOM for screen readers. */
export function RollingNumber({ value, className }: { value: string | number; className?: string }) {
  const str = String(value);
  const prev = useRef(str);
  const [changed, setChanged] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (prev.current === str) return;
    const old = prev.current;
    prev.current = str;
    // Compare from the right so 9 -> 10 flashes both digits, 41 -> 47 only the last.
    const idx = new Set<number>();
    for (let i = 1; i <= str.length; i++) if (str[str.length - i] !== old[old.length - i]) idx.add(str.length - i);
    setChanged(idx);
    const t = setTimeout(() => setChanged(new Set()), 650);
    return () => clearTimeout(t);
  }, [str]);
  return (
    <span className={cn('num inline-flex leading-none', className)}>
      <span className="sr-only">{str}</span>
      <span aria-hidden="true" className="inline-flex">
        {[...str].map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className="relative inline-block h-[1em] w-[0.62em] overflow-hidden">
              <span
                className="flex flex-col transition-transform duration-[350ms] ease-[var(--ease-out-expo)]"
                style={{ transform: `translateY(-${Number(ch)}em)` }}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <span key={d} className={cn('block h-[1em] leading-[1em]', changed.has(i) && 'digit-flash')}>{d}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i} className="inline-block h-[1em] leading-[1em]">{ch}</span>
          ),
        )}
      </span>
    </span>
  );
}
