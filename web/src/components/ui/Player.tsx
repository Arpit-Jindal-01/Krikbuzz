import { useEffect, useRef, useState } from 'react';
import { bareName, cachedPhoto, photoFor, type PlayerPhotoData } from '../../lib/playerRepo';
import { cn } from '../../lib/cn';
import { TeamCrest } from './Cricket';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
const PX: Record<AvatarSize, number> = { xs: 24, sm: 32, md: 44, lg: 64, xl: 96 };

const initialsOf = (name: string) => bareName(name).split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

export interface PlayerAvatarProps {
  /** Full name as the data source spells it. The photo is looked up centrally by this name. */
  name: string;
  size?: AvatarSize | number;
  shape?: 'circle' | 'square';
  /** Small team badge in the corner (e.g. their country flag). */
  team?: { short: string; color: string };
  role?: string;
  className?: string;
}

/**
 * The one component every screen uses to show a player. A verified, licensed photo when we are certain
 * who it is; otherwise a quiet initials tile. Never a stand-in photo, never a broken image icon.
 */
export function PlayerAvatar({ name, size = 'md', shape = 'circle', team, role, className }: PlayerAvatarProps) {
  const px = typeof size === 'number' ? size : PX[size];
  const clean = bareName(name);
  const [photo, setPhoto] = useState<PlayerPhotoData | null>(cachedPhoto(clean) ?? null);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  // Ask for the photo only once the avatar is near the viewport, so long squads do not fire hundreds of requests.
  useEffect(() => {
    setBroken(false);
    setLoaded(false);
    const known = cachedPhoto(clean);
    if (known !== undefined) { setPhoto(known); return; }
    setPhoto(null);
    const el = box.current;
    let off = false;
    const go = () => void photoFor(clean).then((p) => !off && setPhoto(p));
    if (!el || typeof IntersectionObserver === 'undefined') { go(); return () => { off = true; }; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => { off = true; io.disconnect(); };
  }, [clean]);

  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-xl';
  const showImg = !!photo && !broken;
  return (
    <span ref={box} style={{ width: px, height: px }} className={cn('relative inline-block shrink-0', className)} data-player={clean}>
      {/* Reserved box: initials sit underneath until the photo has actually loaded, so nothing shifts or flashes. */}
      <span aria-hidden={showImg && loaded} className={cn('absolute inset-0 grid select-none place-items-center bg-elevated font-heading font-bold text-lime/90 ring-1 ring-inset ring-white/10', radius)} style={{ fontSize: Math.max(9, px * 0.36) }}>
        {initialsOf(name)}
      </span>
      {showImg && (
        <img
          src={photo!.url}
          alt={clean}
          title={`${clean}. Photo: ${photo!.credit}, ${photo!.license}, via Wikimedia Commons`}
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
          className={cn('absolute inset-0 size-full object-cover object-top transition-opacity duration-300', radius, loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
      {team && <TeamCrest short={team.short} color={team.color} size={Math.max(12, Math.round(px * 0.38))} className="absolute -bottom-1 -right-1" />}
      {role && <span className="sr-only">{role}</span>}
    </span>
  );
}

/** Existing call sites (name, numeric size). Same component underneath. */
export function PlayerPhoto({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  return <PlayerAvatar name={name} size={size} className={className} />;
}

export const PhotoCredit = () => (
  <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted">Player photos: Wikimedia Commons contributors under open licences (CC or GODL-India). Players without a verified photo show initials.</p>
);
