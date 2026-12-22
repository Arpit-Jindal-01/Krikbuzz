import { computeStandings } from '../services/standings.js';
import type { FastifyInstance } from 'fastify';
import { scoreboard, type Scoreboard, type ScoreConfig } from '@krik/shared';
import type { Db } from '../db/index.js';
import { rowToBall, type BallRow } from '../db/mappers.js';
import { badRequest, notFound } from '../errors.js';
import { ballsSince, matchExists } from '../services/balls.js';
import { loadSummaries } from '../services/summary.js';

interface TeamRow { id: string; name: string; short: string; color: string; city: string }
interface MatchRow {
  id: string; team_a: string; team_b: string; status: string; title: string; venue: string;
  starts_at: Date | null; last_seq: number; cycle: number;
  config: { maxOvers: number; maxWickets: number; battingFirst?: string };
}

export interface InningsView {
  innings: number;
  battingTeam: string;
  score: Scoreboard;
}

export interface MatchView {
  id: string;
  title: string;
  venue: string;
  status: string;
  startsAt: string | null;
  cycle: number;
  lastSeq: number;
  /** Team id batting in innings 1 of the current cycle (alternates each cycle on the demo loop). */
  battingFirst: string;
  config: { maxOvers: number; maxWickets: number };
  teams: { a: TeamRow; b: TeamRow };
  innings: InningsView[];
}

async function teamsById(db: Db): Promise<Map<string, TeamRow>> {
  const { rows } = await db.query<TeamRow>('SELECT id,name,short,color,city FROM teams');
  return new Map(rows.map((t) => [t.id, t]));
}

export async function buildMatchViews(db: Db, where = '', params: unknown[] = []): Promise<MatchView[]> {
  const teams = await teamsById(db);
  const { rows: matches } = await db.query<MatchRow>(
    `SELECT * FROM matches ${where} ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END, starts_at`,
    params,
  );
  const views: MatchView[] = [];
  for (const m of matches) {
    const { rows } = await db.query<BallRow>(
      'SELECT * FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq',
      [m.id, m.cycle],
    );
    const byInnings = new Map<number, ReturnType<typeof rowToBall>[]>();
    for (const r of rows) {
      const list = byInnings.get(r.innings) ?? [];
      list.push(rowToBall(r));
      byInnings.set(r.innings, list);
    }
    const first = m.config.battingFirst ?? m.team_a;
    const second = first === m.team_a ? m.team_b : m.team_a;
    const base: ScoreConfig = { maxOvers: m.config.maxOvers, maxWickets: m.config.maxWickets };
    const innings: InningsView[] = [];
    const i1 = byInnings.get(1);
    if (i1) {
      const s1 = scoreboard(i1, base);
      innings.push({ innings: 1, battingTeam: first, score: s1 });
      const i2 = byInnings.get(2);
      if (i2) innings.push({ innings: 2, battingTeam: second, score: scoreboard(i2, { ...base, target: s1.runs + 1 }) });
    }
    views.push({
      id: m.id,
      title: m.title,
      venue: m.venue,
      status: m.status,
      startsAt: m.starts_at?.toISOString() ?? null,
      cycle: m.cycle,
      lastSeq: m.last_seq,
      battingFirst: first,
      config: base,
      teams: { a: teams.get(m.team_a)!, b: teams.get(m.team_b)! },
      innings,
    });
  }
  return views;
}

export async function matchRoutes(app: FastifyInstance) {
  app.get('/api/matches', async () => ({ matches: await buildMatchViews(app.db) }));

  /** Highlights of each finished innings in the latest cycle that has any. */
  app.get<{ Params: { id: string } }>('/api/matches/:id/summary', async (req) => {
    if (!(await matchExists(app.db, req.params.id))) throw notFound('Match not found', 'match_not_found');
    return { summaries: await loadSummaries(app.db, req.params.id) };
  });

  app.get<{ Params: { id: string } }>('/api/matches/:id/standings', async (req) => {
    const st = await computeStandings(app.db, req.params.id);
    if (!st) throw notFound('Match not found', 'match_not_found');
    return st;
  });

  app.get<{ Params: { id: string } }>('/api/matches/:id', async (req) => {
    const [view] = await buildMatchViews(app.db, 'WHERE id=$1', [req.params.id]);
    if (!view) throw notFound('Match not found', 'match_not_found');
    const { rows: players } = await app.db.query(
      `SELECT team_id AS "teamId", name, role, batting_order AS "battingOrder", bowling_style AS "bowlingStyle"
       FROM players WHERE team_id = ANY($1) ORDER BY team_id, batting_order`,
      [[view.teams.a.id, view.teams.b.id]],
    );
    return { match: view, squads: { [view.teams.a.id]: players.filter((p) => p.teamId === view.teams.a.id), [view.teams.b.id]: players.filter((p) => p.teamId === view.teams.b.id) } };
  });

  app.get<{ Params: { id: string }; Querystring: { since?: string } }>(
    '/api/matches/:id/balls',
    async (req) => {
      const raw = req.query.since ?? '0';
      const since = Number(raw);
      if (!Number.isInteger(since) || since < 0) throw badRequest('since must be a non-negative integer', 'invalid_since');
      if (!(await matchExists(app.db, req.params.id))) throw notFound('Match not found', 'match_not_found');
      // Page through so a client far behind still gets every ball, in order.
      const out = [];
      let cursor = since;
      for (;;) {
        const page = await ballsSince(app.db, req.params.id, cursor, 2000);
        out.push(...page);
        if (page.length < 2000) break;
        cursor = page[page.length - 1].seq;
      }
      return { balls: out };
    },
  );
}
