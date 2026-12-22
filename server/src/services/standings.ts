import type { Db } from '../db/index.js';

export interface StandingRow { teamId: string; played: number; won: number; lost: number; tied: number; points: number; nrr: number }
export interface Standings { rows: StandingRow[]; matches: number }

interface ScoreJson { runs?: number; wkts?: number; legalBalls?: number; complete?: boolean }

/**
 * Points table from the stored results of every finished match on this fixture (win 2, tie 1).
 * Net run rate counts a team's full quota of overs when it was bowled out, as in real tournaments.
 */
export async function computeStandings(db: Db, matchId: string): Promise<Standings | null> {
  const { rows: m } = await db.query<{ team_a: string; team_b: string; cycle: number; config: { maxOvers: number; maxWickets: number; battingFirst?: string } }>(
    'SELECT team_a, team_b, cycle, config FROM matches WHERE id=$1', [matchId]);
  if (!m[0]) return null;
  const { team_a: a, team_b: b, cycle: cur, config } = m[0];
  const { rows } = await db.query<{ cycle: number; innings: number; score: ScoreJson | null }>(
    `SELECT DISTINCT ON (cycle, innings) cycle, innings, score FROM balls
     WHERE match_id=$1 AND score IS NOT NULL ORDER BY cycle, innings, seq DESC`, [matchId]);
  const by = new Map<number, Map<number, ScoreJson>>();
  for (const r of rows) {
    if (!by.has(r.cycle)) by.set(r.cycle, new Map());
    by.get(r.cycle)!.set(r.innings, r.score ?? {});
  }
  const curFirst = config.battingFirst ?? a;
  const other = (t: string) => (t === a ? b : a);
  const st = new Map<string, { p: number; w: number; l: number; t: number; rf: number; of: number; ra: number; oa: number }>();
  for (const t of [a, b]) st.set(t, { p: 0, w: 0, l: 0, t: 0, rf: 0, of: 0, ra: 0, oa: 0 });
  const maxBalls = config.maxOvers * 6;
  let matches = 0;
  for (const [cycle, inn] of by) {
    const s1 = inn.get(1);
    const s2 = inn.get(2);
    if (!s1 || !s2 || !s2.complete) continue;
    const first = (cur - cycle) % 2 === 0 ? curFirst : other(curFirst); // the demo loop alternates who bats first
    const second = other(first);
    const r1 = s1.runs ?? 0, r2 = s2.runs ?? 0;
    const b1 = (s1.wkts ?? 0) >= config.maxWickets ? maxBalls : s1.legalBalls ?? maxBalls;
    const b2 = (s2.wkts ?? 0) >= config.maxWickets ? maxBalls : s2.legalBalls ?? maxBalls;
    const f = st.get(first)!, s = st.get(second)!;
    f.p++; s.p++; matches++;
    f.rf += r1; f.of += b1 / 6; f.ra += r2; f.oa += b2 / 6;
    s.rf += r2; s.of += b2 / 6; s.ra += r1; s.oa += b1 / 6;
    if (r2 > r1) { s.w++; f.l++; } else if (r2 === r1) { s.t++; f.t++; } else { f.w++; s.l++; }
  }
  const out: StandingRow[] = [...st].map(([teamId, x]) => ({
    teamId, played: x.p, won: x.w, lost: x.l, tied: x.t, points: x.w * 2 + x.t,
    nrr: x.of && x.oa ? Math.round((x.rf / x.of - x.ra / x.oa) * 1000) / 1000 : 0,
  }));
  out.sort((x, y) => y.points - x.points || y.nrr - x.nrr);
  return { rows: out, matches };
}
