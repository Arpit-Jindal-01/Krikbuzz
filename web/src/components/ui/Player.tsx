import { useMatch } from '../../store/match';
import { cn } from '../../lib/cn';

const SKIN = ['#F1C9A5', '#E0AC83', '#C68A62', '#9C6B4A', '#7B5036'];
const HAIR = ['#1B1B1F', '#2B1B12', '#3B2A1E', '#5A3A22', '#8A8A8A'];

const hashOf = (s: string) => {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};

/** Illustrated head-and-shoulders in the player's team shirt colour. Not a photo: generated from the name. */
export function PlayerPhoto({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  const color = useMatch((s) => {
    const squads = s.squads;
    const teams = s.meta?.teams;
    if (!squads || !teams) return null;
    for (const t of [teams.a, teams.b]) if (squads[t.id]?.some((p) => p.name === name)) return t.color;
    return null;
  }) ?? '#0b8f68';
  const h = hashOf(name);
  const skin = SKIN[h % SKIN.length];
  const hair = HAIR[(h >> 3) % HAIR.length];
  const beard = (h >> 5) % 3 === 0;
  const style = (h >> 7) % 3; // 0 short, 1 side-parted, 2 cap
  const dark = color === '#1B1B1F';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={cn('shrink-0 rounded-full', className)}>
      <defs>
        <linearGradient id={`pp-${h}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset="1" stopColor={color} stopOpacity=".35" />
        </linearGradient>
        <clipPath id={`ppc-${h}`}><circle cx="24" cy="24" r="24" /></clipPath>
      </defs>
      <g clipPath={`url(#ppc-${h})`}>
        <rect width="48" height="48" fill={`url(#pp-${h})`} />
        <rect width="48" height="48" fill={color} opacity=".18" />
        {/* shirt */}
        <path d="M4 48c1-9 8-13 20-13s19 4 20 13Z" fill={color} />
        <path d="M18 35.5c1.6 3 3.6 4.2 6 4.2s4.4-1.2 6-4.2" fill="none" stroke={dark ? '#fff' : '#ffffff'} strokeOpacity=".85" strokeWidth="2" />
        {/* neck + head */}
        <rect x="20.5" y="27" width="7" height="9" rx="3" fill={skin} />
        <ellipse cx="24" cy="21" rx="8.2" ry="9.4" fill={skin} />
        {beard && <path d="M16 23c.5 7 4 9.6 8 9.6s7.5-2.6 8-9.6c-2 3-4.6 3.8-8 3.8s-6-.8-8-3.8Z" fill={hair} opacity=".9" />}
        {/* hair / cap */}
        {style === 0 && <path d="M15.6 19.5c-.4-6.6 4-10 8.4-10s8.8 3.4 8.4 10c-1.8-3-4.6-4.6-8.4-4.6s-6.6 1.6-8.4 4.6Z" fill={hair} />}
        {style === 1 && <path d="M15.4 20c-.9-7 3.8-11 9-10.6 4.8.4 8.2 4 7.2 10.6-.6-3.4-2.4-5.4-5-6.2-3 1.4-7.4 2-11.2 6.2Z" fill={hair} />}
        {style === 2 && (
          <g>
            <path d="M15.2 19.5c0-6 4-9.6 8.8-9.6s8.8 3.6 8.8 9.6Z" fill={color} />
            <path d="M14 19.5h20c-1 1.8-3 2.4-5 2.4H19c-2 0-4-.6-5-2.4Z" fill={color} opacity=".8" />
            <rect x="14" y="19" width="20" height="1.4" fill="#fff" opacity=".7" />
          </g>
        )}
        {/* face */}
        <circle cx="20.6" cy="22.4" r="1" fill="#2a1a12" />
        <circle cx="27.4" cy="22.4" r="1" fill="#2a1a12" />
        <path d="M21.4 26.4c1.4 1.2 3.8 1.2 5.2 0" fill="none" stroke="#2a1a12" strokeWidth="1" strokeLinecap="round" />
      </g>
    </svg>
  );
}
