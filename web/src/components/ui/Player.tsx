import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { Avatar } from './Cricket';

export interface PlayerPhotoData { url: string; credit: string; license: string; page: string }

const cache = new Map<string, PlayerPhotoData | null>();
const pending = new Map<string, Promise<PlayerPhotoData | null>>();
let active = 0;
const waiting: (() => void)[] = [];
const slot = () => new Promise<void>((res) => { if (active < 4) { active++; res(); } else waiting.push(() => { active++; res(); }); });
const release = () => { active--; waiting.shift()?.(); };

/** One request per player name per session, at most four at a time. */
function lookup(name: string): Promise<PlayerPhotoData | null> {
  if (cache.has(name)) return Promise.resolve(cache.get(name) ?? null);
  let p = pending.get(name);
  if (!p) {
    p = slot()
      .then(() => api<{ photo: PlayerPhotoData | null }>(`/api/players/photo?name=${encodeURIComponent(name)}`))
      .then((r) => { cache.set(name, r.photo); return r.photo; })
      .catch(() => null) // network trouble: initials now, try again next visit
      .finally(() => { release(); pending.delete(name); });
    pending.set(name, p);
  }
  return p;
}

/**
 * A real, openly licensed photograph of the player (Wikidata / Wikimedia Commons) when one is certain,
 * otherwise a clean initials avatar. Never generated, never guessed.
 */
export function PlayerPhoto({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  const [photo, setPhoto] = useState<PlayerPhotoData | null>(cache.get(name) ?? null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let off = false;
    setBroken(false);
    void lookup(name).then((p) => !off && setPhoto(p));
    return () => { off = true; };
  }, [name]);
  if (!photo || broken) return <Avatar name={name} size={size} className={className} />;
  return (
    <img
      src={photo.url}
      alt={name}
      title={`${name}. Photo: ${photo.credit}, ${photo.license}, via Wikimedia Commons`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      style={{ width: size, height: size }}
      className={cn('shrink-0 rounded-full bg-elevated object-cover object-top', className)}
    />
  );
}

export const PhotoCredit = () => (
  <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted">Player photos: Wikimedia Commons contributors under open licences (CC or GODL-India). Players without a verified photo show initials.</p>
);
