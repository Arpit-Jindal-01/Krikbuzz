import type { Db } from '../db/index.js';

/**
 * Real matches, score only. CricketData.org's free plan allows 100 calls a day, so one poll every 20 minutes
 * (72 a day) is the most we can afford, the result is shared through Postgres so every instance serves it, and a
 * restart never spends a call when the stored copy is still fresh.
 */
export interface RealMatch {
  id: string;
  name: string;
  format: string;
  status: string;
  live: boolean;
  ended: boolean;
  upcoming: boolean;
  venue: string;
  date: string;
  teams: { name: string; short: string; img: string | null; score: { runs: number; wickets: number; overs: number } | null }[];
  scores: { label: string; runs: number; wickets: number; overs: number }[];
}

export interface CardInnings {
  label: string;
  batting: { name: string; how: string; runs: number; balls: number; fours: number; sixes: number; sr: number }[];
  bowling: { name: string; overs: number; maidens: number; runs: number; wickets: number; eco: number }[];
}
export interface RealScorecard {
  innings: CardInnings[];
  fetchedAt: number;
}

export interface RealMatchesSnapshot {
  matches: RealMatch[];
  fetchedAt: number;
}

const ENDPOINT = 'https://api.cricapi.com/v1/currentMatches';
export const POLL_MS = 20 * 60_000; // 72 calls a day, leaving room for scorecard opens
const CARD_LIVE_MS = 10 * 60_000;
const CARD_DONE_MS = 6 * 3_600_000;
const RESERVE = 4; // never spend the last few calls of the day
const KEY = 'real_matches_v4';
const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Defensive: the provider's shape is only partly documented, so anything odd is dropped rather than shown. */
export function normalize(payload: unknown): RealMatch[] {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: RealMatch[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Record<string, unknown>;
    const id = str(m.id, 60);
    const name = str(m.name, 140);
    if (!id || !name) continue;
    const started = m.matchStarted === true;
    const info = Array.isArray(m.teamInfo) ? (m.teamInfo as Record<string, unknown>[]) : [];
    const names = Array.isArray(m.teams) ? (m.teams as unknown[]).map((t) => str(t, 60)) : [];
    const scores = (Array.isArray(m.score) ? (m.score as Record<string, unknown>[]) : []).slice(0, 4).map((s) => ({
      label: str(s.inning, 60).replace(/\s+Inning\s*\d*$/i, ''),
      runs: num(s.r),
      wickets: num(s.w),
      overs: num(s.o),
    }));
    // Labels are not always the exact team name ("jammu and kashmir", "Uttarakhand,Baroda"): match exactly first,
    // then give a team that is left over the next unused score.
    const used = new Set<number>();
    const pick = (n: string, exact: boolean) => {
      const i = scores.findIndex((sc, k) => !used.has(k) && (exact ? sc.label.toLowerCase() === n.toLowerCase() : true));
      if (i < 0) return null;
      used.add(i);
      const { runs, wickets, overs } = scores[i];
      return { runs, wickets, overs };
    };
    const base = names.slice(0, 2).map((n) => {
      const i = info.find((x) => str(x.name, 60) === n);
      const img = str(i?.img, 200);
      return { name: n, short: (str(i?.shortname, 6) || n.slice(0, 3)).toUpperCase(), img: img.startsWith('https://') ? img : null, score: pick(n, true) };
    });
    const teams = base.map((t) => (t.score ? t : { ...t, score: pick(t.name, false) }));
    if (teams.length < 2) continue;
    const ended = m.matchEnded === true;
    out.push({
      id,
      name,
      format: str(m.matchType, 12).toUpperCase(),
      status: str(m.status, 160),
      live: started && !ended,
      ended,
      upcoming: !started,
      venue: str(m.venue, 100),
      date: str(m.dateTimeGMT, 30) || str(m.date, 30),
      teams,
      scores,
    });
  }
  // Live first, then the latest results, then the next fixtures soonest first; short lists keep Home calm.
  const live = out.filter((x) => x.live).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const recent = out.filter((x) => x.ended).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const next = out.filter((x) => x.upcoming).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  return [...live, ...recent, ...next];
}

const nm = (v: unknown) => (v && typeof v === 'object' ? str((v as { name?: unknown }).name, 60) : str(v, 60));

/** Provider scorecard -> our shape. Field names are read defensively because the provider is loosely documented. */
export function normalizeScorecard(payload: unknown): CardInnings[] {
  const card = (payload as { data?: { scorecard?: unknown } })?.data?.scorecard;
  if (!Array.isArray(card)) return [];
  return card.slice(0, 4).flatMap((inn): CardInnings[] => {
    if (!inn || typeof inn !== 'object') return [];
    const i = inn as Record<string, unknown>;
    const batting = (Array.isArray(i.batting) ? (i.batting as Record<string, unknown>[]) : []).slice(0, 15).flatMap((b) => {
      const name = nm(b?.batsman ?? b?.batter ?? b?.name);
      if (!name) return [];
      const how = str(b['dismissal-text'] ?? b.dismissalText ?? b.dismissal, 90);
      return [{ name, how: how || 'not out', runs: num(b.r), balls: num(b.b), fours: num(b['4s']), sixes: num(b['6s']), sr: num(b.sr) }];
    });
    const bowling = (Array.isArray(i.bowling) ? (i.bowling as Record<string, unknown>[]) : []).slice(0, 12).flatMap((b) => {
      const name = nm(b?.bowler ?? b?.name);
      if (!name) return [];
      return [{ name, overs: num(b.o), maidens: num(b.m), runs: num(b.r), wickets: num(b.w), eco: num(b.eco) }];
    });
    if (!batting.length && !bowling.length) return [];
    return [{ label: str(i.inning, 60).replace(/\s+Inning\s*\d*$/i, '') || 'Innings', batting, bowling }];
  });
}

export class RealMatchService {
  private inflight = new Map<string, Promise<RealScorecard | null>>();
  private timer: NodeJS.Timeout | null = null;
  private warnedAt = 0;

  constructor(
    private db: Db | null,
    private apiKey: string | undefined,
    private f: typeof fetch = fetch,
    private now: () => number = Date.now,
  ) {}

  get enabled(): boolean {
    return !!this.apiKey && !!this.db;
  }

  async get(): Promise<RealMatchesSnapshot | null> {
    if (!this.db) return null;
    const { rows } = await this.db.query('SELECT value FROM kv WHERE key=$1', [KEY]);
    return (rows[0]?.value as RealMatchesSnapshot | undefined) ?? null;
  }

  /** One provider call. Returns false when skipped or failed; the last good copy stays in place. */
  async refresh(force = false): Promise<boolean> {
    if (!this.enabled || !this.db) return false;
    const prev = await this.get();
    if (!force && prev && this.now() - prev.fetchedAt < POLL_MS - 30_000) return false;
    try {
      const res = await this.f(`${ENDPOINT}?apikey=${encodeURIComponent(this.apiKey!)}&offset=0`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`provider ${res.status}`);
      const body = (await res.json()) as { status?: string; reason?: string; info?: { hitsToday?: number; hitsLimit?: number } };
      if (body.status && body.status !== 'success') throw new Error(`provider: ${String(body.reason ?? body.status).slice(0, 80)}`);
      await this.noteHits(body.info);
      const snap: RealMatchesSnapshot = { matches: normalize(body), fetchedAt: this.now() };
      await this.db.query(
        `INSERT INTO kv (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
        [KEY, JSON.stringify(snap)],
      );
      return true;
    } catch (e) {
      if (this.now() - this.warnedAt > 3_600_000) {
        this.warnedAt = this.now();
        console.warn(`[real] could not refresh real matches: ${(e as Error).message}`);
      }
      return false;
    }
  }

  private async noteHits(info?: { hitsToday?: number; hitsLimit?: number }) {
    if (!this.db || typeof info?.hitsToday !== 'number') return;
    await this.db.query(
      `INSERT INTO kv (key,value,updated_at) VALUES ('real_hits',$1,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
      [JSON.stringify({ hitsToday: info.hitsToday, hitsLimit: info.hitsLimit ?? 100, at: this.now() })],
    );
  }

  private async budgetLeft(): Promise<boolean> {
    if (!this.db) return false;
    const { rows } = await this.db.query("SELECT value FROM kv WHERE key='real_hits'");
    const h = rows[0]?.value as { hitsToday: number; hitsLimit: number; at: number } | undefined;
    if (!h) return true;
    const sameDay = new Date(h.at).toDateString() === new Date(this.now()).toDateString();
    return !sameDay || h.hitsToday < h.hitsLimit - RESERVE;
  }

  /** Full scorecard of one match from the current list. Cached, de-duplicated and budget-guarded. */
  async scorecard(id: string): Promise<{ match: RealMatch; card: RealScorecard } | null> {
    const snap = await this.get();
    const match = snap?.matches.find((m) => m.id === id);
    if (!this.enabled || !this.db || !match) return null;
    const key = `real_sc_${id}`;
    const { rows } = await this.db.query('SELECT value FROM kv WHERE key=$1', [key]);
    const cached = rows[0]?.value as RealScorecard | undefined;
    const ttl = match.ended ? CARD_DONE_MS : CARD_LIVE_MS;
    if (cached && this.now() - cached.fetchedAt < ttl) return { match, card: cached };
    if (!(await this.budgetLeft())) return cached ? { match, card: cached } : null;
    let p = this.inflight.get(id);
    if (!p) {
      p = this.fetchCard(id, key).finally(() => this.inflight.delete(id));
      this.inflight.set(id, p);
    }
    const fresh = await p;
    const card = fresh ?? cached;
    return card ? { match, card } : null;
  }

  private async fetchCard(id: string, key: string): Promise<RealScorecard | null> {
    try {
      const res = await this.f(`https://api.cricapi.com/v1/match_scorecard?apikey=${encodeURIComponent(this.apiKey!)}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`provider ${res.status}`);
      const body = (await res.json()) as { status?: string; reason?: string; info?: { hitsToday?: number; hitsLimit?: number } };
      await this.noteHits(body.info);
      const missing = body.status && body.status !== 'success' && /not found/i.test(String(body.reason ?? ''));
      if (body.status && body.status !== 'success' && !missing) throw new Error(`provider: ${String(body.reason ?? body.status).slice(0, 80)}`);
      // "Not found" is an answer, not a failure: remember it so reopening the match does not spend another call.
      const card: RealScorecard = { innings: missing ? [] : normalizeScorecard(body), fetchedAt: this.now() };
      if (!card.innings.length && !missing) console.warn(`[real] scorecard for ${id} had no innings; provider keys: ${Object.keys((body as { data?: object }).data ?? {}).join(',')}`);
      await this.db!.query(
        `INSERT INTO kv (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
        [key, JSON.stringify(card)],
      );
      return card;
    } catch (e) {
      console.warn(`[real] scorecard fetch failed: ${(e as Error).message}`);
      return null;
    }
  }

  /** `canPoll` is the leader check, so several instances never multiply the call count. */
  start(canPoll: () => boolean = () => true) {
    if (!this.enabled || this.timer) return;
    const tick = () => { if (canPoll()) void this.refresh(); };
    setTimeout(tick, 4000);
    this.timer = setInterval(tick, POLL_MS);
    this.timer.unref?.();
    console.log('[real] real matches enabled (score only, polled every 20 minutes)');
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
