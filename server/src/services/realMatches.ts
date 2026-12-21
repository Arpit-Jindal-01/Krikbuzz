import type { Db } from '../db/index.js';

/**
 * Real matches, score only. CricketData.org's free plan allows 100 calls a day, so one poll every 16 minutes
 * (90 a day) is the most we can afford, the result is shared through Postgres so every instance serves it, and a
 * restart never spends a call when the stored copy is still fresh.
 */
export interface RealMatch {
  id: string;
  name: string;
  format: string;
  status: string;
  live: boolean;
  ended: boolean;
  venue: string;
  date: string;
  teams: { name: string; short: string; score: { runs: number; wickets: number; overs: number } | null }[];
  scores: { label: string; runs: number; wickets: number; overs: number }[];
}

export interface RealMatchesSnapshot {
  matches: RealMatch[];
  fetchedAt: number;
}

const ENDPOINT = 'https://api.cricapi.com/v1/currentMatches';
export const POLL_MS = 16 * 60_000;
const KEY = 'real_matches_v2';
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
    if (!started) continue; // upcoming fixtures are not worth a card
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
      return { name: n, short: (str(i?.shortname, 6) || n.slice(0, 3)).toUpperCase(), score: pick(n, true) };
    });
    const teams = base.map((t) => (t.score ? t : { ...t, score: pick(t.name, false) }));
    if (teams.length < 2) continue;
    const ended = m.matchEnded === true;
    out.push({
      id,
      name,
      format: str(m.matchType, 12).toUpperCase(),
      status: str(m.status, 160),
      live: !ended,
      ended,
      venue: str(m.venue, 100),
      date: str(m.dateTimeGMT, 30) || str(m.date, 30),
      teams,
      scores,
    });
  }
  // Live first, then most recently started; a short list keeps the Home screen calm.
  return out.sort((a, b) => Number(b.live) - Number(a.live) || b.date.localeCompare(a.date)).slice(0, 6);
}

export class RealMatchService {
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

  /** `canPoll` is the leader check, so several instances never multiply the call count. */
  start(canPoll: () => boolean = () => true) {
    if (!this.enabled || this.timer) return;
    const tick = () => { if (canPoll()) void this.refresh(); };
    setTimeout(tick, 4000);
    this.timer = setInterval(tick, POLL_MS);
    this.timer.unref?.();
    console.log('[real] real matches enabled (score only, polled every 16 minutes)');
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
