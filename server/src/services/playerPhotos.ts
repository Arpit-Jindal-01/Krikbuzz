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
const UA = { 'user-agent': 'KrikbuzzLive/1.0 (https://krikbuzz-production.up.railway.app; cricket fan app)' };
/** Wikidata country items for the nations in our squads, used only to tell apart two cricketers with the same name. */
const COUNTRY: Record<string, string> = { india: 'Q668', australia: 'Q408', england: 'Q21', 'new zealand': 'Q664', 'south africa': 'Q258', pakistan: 'Q843', 'sri lanka': 'Q854', bangladesh: 'Q902', afghanistan: 'Q889' };
const norm = (n: string) => n.trim().replace(/\s+/g, ' ').toLowerCase();
const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'").replace(/\s+/g, ' ').trim();
const OPEN_LICENSE = /^(cc[ -]|cc0|public domain|pd[ -]|godl)/i; // CC family, public domain, India's Government Open Data Licence (attribution)
const IMG_HOST = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;

export class PlayerPhotoService {
  private inflight = new Map<string, Promise<PlayerPhoto | null>>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Wikimedia asks API clients to go gently: one request at a time, spaced out. */
  constructor(private readonly db: Db, private readonly f: typeof fetch = fetch, private readonly gapMs = 700) {}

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
    const row = await this.db.query<{ value: Cached }>('SELECT value FROM kv WHERE key=$1', [`pphoto3:${key}`]);
    const c = row.rows[0]?.value;
    if (c && Date.now() - c.at < (c.photo ? HIT_TTL : MISS_TTL)) return c.photo;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.resolve(name.trim())
        .then(async (photo) => {
          await this.db.query(
            `INSERT INTO kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()`,
            [`pphoto3:${key}`, JSON.stringify({ photo, at: Date.now() } satisfies Cached)],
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
      for (let attempt = 0; ; attempt++) {
        const r = await this.f(url, { headers: UA, signal: AbortSignal.timeout(8000) });
        if (r.status === 429 && attempt < 2) {
          const wait = Math.min(20, Number(r.headers.get('retry-after')) || 5 * (attempt + 1));
          await new Promise((res) => setTimeout(res, this.gapMs ? wait * 1000 : 0));
          continue;
        }
        if (!r.ok) throw new Error(String(r.status));
        const out = await r.json();
        // MediaWiki reports throttling and faults inside a 200 body: that is a failure to retry later, never a "no photo" answer.
        if (out?.error) throw new Error(`api_error:${out.error.code ?? 'unknown'}`);
        if (this.gapMs) await new Promise((res) => setTimeout(res, this.gapMs));
        return out;
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async resolve(name: string): Promise<PlayerPhoto | null> {
    const s = await this.json(`${WD}?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&type=item&limit=10&format=json`);
    // Candidates are chosen by what they ARE in Wikidata (a human whose occupation is cricketer), never by a description string.
    const ids: string[] = (s.search ?? []).filter((x: any) => norm(x.label ?? '') === norm(name)).map((x: any) => x.id).slice(0, 6);
    if (!ids.length) return null;
    const e = await this.json(`${WD}?action=wbgetentities&ids=${ids.join('|')}&props=claims&format=json`);
    const has = (claims: any, prop: string, id: string) => (claims?.[prop] ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === id);
    let cands = ids.map((id) => ({ id, claims: e.entities?.[id]?.claims })).filter((c) => has(c.claims, 'P106', CRICKETER) && has(c.claims, 'P31', 'Q5'));
    if (cands.length > 1) {
      // Same name, several cricketers: use the squad's country when we know it; otherwise show no photo rather than guess.
      const team = (await this.db.query<{ name: string }>('SELECT t.name FROM players p JOIN teams t ON t.id = p.team_id WHERE p.name = $1 LIMIT 1', [name])).rows[0]?.name;
      const q = team ? COUNTRY[team.toLowerCase()] : undefined;
      cands = q ? cands.filter((c) => has(c.claims, 'P27', q) || has(c.claims, 'P1532', q)) : [];
    }
    if (cands.length !== 1) return null;
    const { id, claims } = cands[0];
    const file: unknown = claims.P18?.[0]?.mainsnak?.datavalue?.value;
    if (typeof file !== 'string') return null;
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
