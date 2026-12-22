import type { Db } from '../db/index.js';

export interface PlayerTeam { id: string; name: string; short: string; color: string }
export interface PlayerListItem { id: number; name: string; role: string; bowlingStyle: string | null; team: PlayerTeam }
export interface BattingStats { innings: number; runs: number; balls: number; fours: number; sixes: number; highest: number; fifties: number; dismissals: number; average: number | null; strikeRate: number | null }
export interface BowlingStats { innings: number; balls: number; overs: string; runs: number; wickets: number; best: string | null; economy: number | null; average: number | null }
export interface FormEntry { runs: number; balls: number; out: boolean; matchId: string }
export interface PlayerProfile extends PlayerListItem { batting: BattingStats; bowling: BowlingStats; form: FormEntry[]; scope: string }

const SELECT = `SELECT p.id, p.name, p.role, p.bowling_style AS "bowlingStyle", t.id AS tid, t.name AS tname, t.short AS tshort, t.color AS tcolor
  FROM players p JOIN teams t ON t.id = p.team_id`;
type Row = { id: number; name: string; role: string; bowlingStyle: string | null; tid: string; tname: string; tshort: string; tcolor: string };
const item = (r: Row): PlayerListItem => ({ id: r.id, name: r.name, role: r.role, bowlingStyle: r.bowlingStyle, team: { id: r.tid, name: r.tname, short: r.tshort, color: r.tcolor } });
const like = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Name search: every word must appear in the player's name or team ("kohli", "virat k", "india bumrah"). */
export async function searchPlayers(db: Db, q: string, limit = 20): Promise<PlayerListItem[]> {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length || words.join('').length < 2) return [];
  const conds = words.map((_, i) => `(p.name ILIKE $${i + 1} OR t.name ILIKE $${i + 1} OR t.short ILIKE $${i + 1})`).join(' AND ');
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE ${conds} ORDER BY (lower(p.name) LIKE $${words.length + 1}) DESC, p.name LIMIT ${Math.min(50, limit)}`,
    [...words.map(like), `${words[0]}%`],
  );
  return rows.map(item);
}

export async function playerProfile(db: Db, id: number): Promise<PlayerProfile | null> {
  const { rows } = await db.query<Row>(`${SELECT} WHERE p.id = $1`, [id]);
  if (!rows[0]) return null;
  const base = item(rows[0]);
  const name = base.name;

  const bat = (await db.query<{ match_id: string; runs: number; balls: number; fours: number; sixes: number; last: number }>(
    `SELECT match_id, sum(runs_bat)::int AS runs,
            count(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::int AS balls,
            count(*) FILTER (WHERE runs_bat = 4)::int AS fours, count(*) FILTER (WHERE runs_bat = 6)::int AS sixes, max(seq) AS last
     FROM balls WHERE batter = $1 GROUP BY match_id, cycle, innings ORDER BY max(ts) DESC, max(seq) DESC`,
    [name],
  )).rows;
  const outs = (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM balls WHERE player_out = $1 AND wicket_kind IS NOT NULL', [name])).rows[0]?.n ?? 0;
  const runs = bat.reduce((n, x) => n + x.runs, 0);
  const balls = bat.reduce((n, x) => n + x.balls, 0);
  const batting: BattingStats = {
    innings: bat.length, runs, balls,
    fours: bat.reduce((n, x) => n + x.fours, 0), sixes: bat.reduce((n, x) => n + x.sixes, 0),
    highest: bat.reduce((m, x) => Math.max(m, x.runs), 0), fifties: bat.filter((x) => x.runs >= 50).length,
    dismissals: outs, average: outs ? r2(runs / outs) : null, strikeRate: balls ? r1((runs / balls) * 100) : null,
  };

  const bowl = (await db.query<{ legal: number; runs: number; wkts: number }>(
    `SELECT count(*) FILTER (WHERE legal)::int AS legal,
            coalesce(sum(runs_bat + CASE WHEN extra_type IN ('bye','legbye') THEN 0 ELSE extras END),0)::int AS runs,
            count(*) FILTER (WHERE wicket_kind IS NOT NULL AND wicket_kind <> 'runout')::int AS wkts
     FROM balls WHERE bowler = $1 GROUP BY match_id, cycle, innings`,
    [name],
  )).rows;
  const legal = bowl.reduce((n, x) => n + x.legal, 0);
  const bRuns = bowl.reduce((n, x) => n + x.runs, 0);
  const wickets = bowl.reduce((n, x) => n + x.wkts, 0);
  const best = [...bowl].sort((a, b) => b.wkts - a.wkts || a.runs - b.runs)[0];
  const bowling: BowlingStats = {
    innings: bowl.length, balls: legal, overs: `${Math.floor(legal / 6)}.${legal % 6}`, runs: bRuns, wickets,
    best: best && best.wkts > 0 ? `${best.wkts}/${best.runs}` : null,
    economy: legal ? r2(bRuns / (legal / 6)) : null, average: wickets ? r2(bRuns / wickets) : null,
  };

  const form = bat.slice(0, 5).map((x) => ({ runs: x.runs, balls: x.balls, out: false, matchId: x.match_id }));
  return { ...base, batting, bowling, form, scope: 'Across every match played in Krikbuzz Live' };
}
