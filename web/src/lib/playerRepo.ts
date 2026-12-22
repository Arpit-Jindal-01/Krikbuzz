import { api } from './api';

/**
 * The single place the app learns what a player looks like. Every screen asks here by name, so the same
 * player gets the same verified photo (or the same initials) everywhere. Lookups are batched, de-duplicated
 * and cached for the session; the server keeps the long-term cache and the licence record.
 */
export interface PlayerPhotoData { url: string; credit: string; license: string; page: string; wikidata: string }

const cache = new Map<string, PlayerPhotoData | null>();
const inflight = new Map<string, Promise<PlayerPhotoData | null>>();
let queue: { name: string; res: (p: PlayerPhotoData | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const batch = queue.splice(0, 30);
  if (queue.length) timer = setTimeout(flush, 60);
  const names = [...new Set(batch.map((b) => b.name))];
  try {
    const { photos } = await api<{ photos: Record<string, PlayerPhotoData | null> }>(`/api/players/photos?names=${encodeURIComponent(names.join('|'))}`);
    for (const n of names) cache.set(n, photos[n] ?? null);
    for (const b of batch) b.res(photos[b.name] ?? null);
  } catch {
    for (const b of batch) b.res(null); // not cached: a later visit tries again
  }
  for (const n of names) inflight.delete(n);
}

export const cachedPhoto = (name: string) => cache.get(name);

export function photoFor(name: string): Promise<PlayerPhotoData | null> {
  if (cache.has(name)) return Promise.resolve(cache.get(name) ?? null);
  let p = inflight.get(name);
  if (!p) {
    p = new Promise((res) => {
      queue.push({ name, res });
      timer ??= setTimeout(flush, 40);
    });
    inflight.set(name, p);
  }
  return p;
}

/** Scorecard names carry markers such as "(c)" or a dagger; the lookup wants the bare name. */
export const bareName = (n: string) => n.replace(/\(.*?\)|[†*]/g, '').replace(/\s+/g, ' ').trim();
