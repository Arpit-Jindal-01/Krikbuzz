import type { Db } from '../db/index.js';

/**
 * Real player photographs from Wikidata + Wikimedia Commons (free, openly licensed).
 * Safety rules so a photo can never sit under the wrong name:
 *  - the Wikidata item must be a human whose occupation is cricketer and whose label equals the name exactly;
 *  - if more than one cricketer shares the name, we show no photo rather than guess;
 *  - only Creative Commons / public-domain files are accepted, and the credit travels with the photo.
 * Results (including "no photo") are cached in Postgres so each name costs a handful of requests once.
 */
export interface PlayerPhoto { url: string; credit: string; license: string; page: string; wikidata: string }
type Cached = { photo: PlayerPhoto | null; at: number };

const HIT_TTL = 30 * 86_400_000;
const MISS_TTL = 7 * 86_400_000;
const CRICKETER = 'Q12299841';
const WD = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const UA = { 'user-agent': 'KrikbuzzLive/1.0 (cricket fan app)' };
const norm = (n: string) => n.trim().replace(/\s+/g, ' ').toLowerCase();
const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'").replace(/\s+/g, ' ').trim();
const OPEN_LICENSE = /^(cc[ -]|cc0|public domain|pd[ -]|godl)/i; // CC family, public domain, India's Government Open Data Licence (attribution)
const IMG_HOST = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

export class PlayerPhotoService {
  private inflight = new Map<string, Promise<PlayerPhoto | null>>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Wikimedia asks API clients to go gently: one request at a time, spaced out. */
  constructor(private readonly db: Db, private readonly f: typeof fetch = fetch, private readonly gapMs = 400) {}

  /** Resolve a list of names in the background (squads), one at a time, so first visits find them cached. */
  async prewarm(names: string[]): Promise<void> {
    for (const n of names) {
      if (PlayerPhotoService.valid(n)) await this.get(n).catch(() => undefined);
    }
  }

  static valid(name: string): boolean {
    return /^[\p{L}][\p{L} .'’-]{1,58}$/u.test(name.trim());
  }

  async get(name: string): Promise<PlayerPhoto | null> {
    const key = norm(name);
    const row = await this.db.query<{ value: Cached }>('SELECT value FROM kv WHERE key=$1', [`pphoto:${key}`]);
    const c = row.rows[0]?.value;
    if (c && Date.now() - c.at < (c.photo ? HIT_TTL : MISS_TTL)) return c.photo;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.resolve(name.trim())
        .then(async (photo) => {
          await this.db.query(
            `INSERT INTO kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()`,
            [`pphoto:${key}`, JSON.stringify({ photo, at: Date.now() } satisfies Cached)],
          );
          return photo;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    try { return await p; } catch { return c?.photo ?? null; } // network trouble: serve stale, never cache the failure
  }

  private json(url: string): Promise<any> {
    const run = async () => {
      const r = await this.f(url, { headers: UA, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      const out = await r.json();
      if (this.gapMs) await new Promise((res) => setTimeout(res, this.gapMs));
      return out;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async resolve(name: string): Promise<PlayerPhoto | null> {
    const s = await this.json(`${WD}?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&type=item&limit=10&format=json`);
    const hits = (s.search ?? []).filter((x: any) => norm(x.label ?? '') === norm(name) && /cricket/i.test(x.description ?? ''));
    if (hits.length !== 1) return null; // none, or ambiguous
    const id: string = hits[0].id;
    const e = await this.json(`${WD}?action=wbgetentities&ids=${id}&props=claims&format=json`);
    const claims = e.entities?.[id]?.claims ?? {};
    const isCricketer = (claims.P106 ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === CRICKETER);
    const isHuman = (claims.P31 ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === 'Q5');
    const file: unknown = claims.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!isCricketer || !isHuman || typeof file !== 'string') return null;
    const c = await this.json(`${COMMONS}?action=query&titles=${encodeURIComponent(`File:${file}`)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=240&format=json`);
    const page = Object.values(c.query?.pages ?? {})[0] as any;
    const ii = page?.imageinfo?.[0];
    const license = strip(ii?.extmetadata?.LicenseShortName?.value ?? '');
    if (!IMG_HOST.test(ii?.thumburl ?? '') || !OPEN_LICENSE.test(license)) return null;
    return {
      url: ii.thumburl,
      credit: strip(ii.extmetadata?.Artist?.value ?? 'Wikimedia Commons contributor').slice(0, 100),
      license,
      page: String(ii.descriptionurl ?? '').startsWith('https://commons.wikimedia.org/') ? ii.descriptionurl : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
      wikidata: id,
    };
  }
}
