import { BUCKETS, bucketOf, predictionPoints, type Bucket } from '@krik/shared';
import type { Db } from '../db/index.js';
import { badRequest, conflict, HttpError, notFound } from '../errors.js';
import { matchChannel, type Bus } from '../realtime/bus.js';
import type { MatchEngine } from '../sim/engine.js';

export interface OverRef { cycle: number; innings: number; over: number }

export interface LeaderRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  scored: number;
  exact: number;
  adjacent: number;
  /** Share (0-100) of scored predictions that earned any points. */
  accuracy: number;
}

const locked = (msg = 'This over has started: predictions are locked') => new HttpError(423, 'prediction_locked', msg);

async function hasBalls(db: Db, matchId: string, k: OverRef): Promise<boolean> {
  const { rowCount } = await db.query(
    'SELECT 1 FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4 LIMIT 1',
    [matchId, k.cycle, k.innings, k.over],
  );
  return !!rowCount;
}

/**
 * Submit a prediction for the over that is currently open. The ball table is the authority on
 * "locked": even if the in-memory phase lags a few ms behind, an over with any ball is locked.
 */
export async function submitPrediction(
  db: Db,
  engine: MatchEngine | undefined,
  matchId: string,
  userId: string,
  input: { innings: number; over: number; bucket: Bucket },
) {
  const open = engine?.openOver() ?? null;
  const isOpen = !!open && open.innings === input.innings && open.over === input.over;
  if (!isOpen) {
    // Distinguish "already started/finished" (423) from "not the next over" (400).
    const cycle = engine?.cycle ?? 0;
    if (await hasBalls(db, matchId, { cycle, innings: input.innings, over: input.over })) throw locked();
    throw badRequest('You can only predict the next over that has not started', 'not_upcoming_over');
  }
  const ref: OverRef = { cycle: open!.cycle, innings: open!.innings, over: open!.over };
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO predictions (match_id, user_id, cycle, innings, over, bucket)
     SELECT $1, $2, $3, $4, $5, $6
     WHERE NOT EXISTS (SELECT 1 FROM balls WHERE match_id=$1 AND cycle=$3 AND innings=$4 AND over=$5)
     ON CONFLICT (match_id, user_id, cycle, innings, over) DO NOTHING
     RETURNING id`,
    [matchId, userId, ref.cycle, ref.innings, ref.over, input.bucket],
  );
  if (!rows.length) {
    if (await hasBalls(db, matchId, ref)) throw locked();
    throw conflict('You already predicted this over', 'duplicate_prediction');
  }
  return { ...ref, bucket: input.bucket, points: null as number | null };
}

/** Pure ranking (competition ranking on points, then exact hits). Input must be pre-sorted. */
export function rankRows(rows: Omit<LeaderRow, 'rank' | 'accuracy'>[]): LeaderRow[] {
  let prev: { points: number; exact: number } | null = null;
  let rank = 0;
  return rows.map((r, i) => {
    if (!prev || prev.points !== r.points || prev.exact !== r.exact) rank = i + 1;
    prev = r;
    return { ...r, rank, accuracy: r.scored ? Math.round(((r.exact + r.adjacent) / r.scored) * 100) : 0 };
  });
}

export async function leaderboard(db: Db, matchId: string): Promise<LeaderRow[]> {
  const { rows } = await db.query<Omit<LeaderRow, 'rank' | 'accuracy'>>(
    `SELECT u.id AS "userId", u.name,
            COALESCE(SUM(p.points),0)::int AS points,
            COUNT(p.points)::int AS scored,
            (COUNT(*) FILTER (WHERE p.points = 10))::int AS exact,
            (COUNT(*) FILTER (WHERE p.points = 3))::int AS adjacent
       FROM predictions p JOIN users u ON u.id = p.user_id
      WHERE p.match_id=$1 AND p.points IS NOT NULL
      GROUP BY u.id, u.name
      ORDER BY points DESC, exact DESC, u.name ASC, u.id ASC`,
    [matchId],
  );
  return rankRows(rows);
}

export async function myPredictions(db: Db, matchId: string, userId: string, limit = 30) {
  const { rows } = await db.query(
    `SELECT p.cycle, p.innings, p.over, p.bucket, p.points, p.created_at AS "createdAt",
            CASE WHEN p.points IS NULL THEN NULL ELSE
              (SELECT SUM(b.runs_bat + b.extras)::int FROM balls b
                WHERE b.match_id=p.match_id AND b.cycle=p.cycle AND b.innings=p.innings AND b.over=p.over)
            END AS actual
       FROM predictions p
      WHERE p.match_id=$1 AND p.user_id=$2
      ORDER BY p.id DESC LIMIT $3`,
    [matchId, userId, limit],
  );
  return rows as { cycle: number; innings: number; over: number; bucket: Bucket; points: number | null; createdAt: string; actual: number | null }[];
}

async function split(db: Db, matchId: string, k: OverRef) {
  const { rows } = await db.query<{ bucket: Bucket; n: number }>(
    `SELECT bucket, COUNT(*)::int AS n FROM predictions
      WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4 GROUP BY bucket`,
    [matchId, k.cycle, k.innings, k.over],
  );
  const buckets = Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;
  for (const r of rows) buckets[r.bucket] = r.n;
  return { ...k, total: BUCKETS.reduce((n, b) => n + buckets[b], 0), buckets };
}

/**
 * Crowd split. The open over only reveals a head-count (so nobody herds); once an over locks
 * its bucket split is public.
 */
export async function crowd(db: Db, engine: MatchEngine | undefined, matchId: string) {
  const open = engine?.openOver() ?? null;
  let openInfo: (OverRef & { total: number }) | null = null;
  if (open) {
    const s = await split(db, matchId, open);
    openInfo = { cycle: open.cycle, innings: open.innings, over: open.over, total: s.total };
  }
  const { rows } = await db.query<OverRef>(
    'SELECT cycle, innings, over FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1',
    [matchId],
  );
  const current = rows[0] ? await split(db, matchId, rows[0]) : null;
  return { open: openInfo, current };
}

/**
 * Score every finished over that still has unscored predictions. Safe to call after every ball and
 * from several processes: rows are locked and only `points IS NULL` rows are touched.
 */
export async function scoreFinished(db: Db, bus: Bus | null, matchId: string, cycle: number) {
  const { rows: finished } = await db.query<{ innings: number; over: number; runs: number }>(
    `SELECT p.innings, p.over, SUM(b.runs_bat + b.extras)::int AS runs
       FROM (SELECT DISTINCT innings, over FROM predictions
              WHERE match_id=$1 AND cycle=$2 AND points IS NULL) p
       JOIN balls b ON b.match_id=$1 AND b.cycle=$2 AND b.innings=p.innings AND b.over=p.over
      GROUP BY p.innings, p.over
     HAVING SUM(b.legal::int) >= 6 OR bool_or((b.score->>'complete')::boolean)`,
    [matchId, cycle],
  );
  const scored: { userId: string; innings: number; over: number; cycle: number; bucket: Bucket; points: number; actual: number }[] = [];
  for (const f of finished) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ id: string; user_id: string; bucket: Bucket }>(
        `SELECT id, user_id, bucket FROM predictions
          WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4 AND points IS NULL FOR UPDATE`,
        [matchId, cycle, f.innings, f.over],
      );
      for (const r of rows) {
        const points = predictionPoints(r.bucket, f.runs);
        await client.query('UPDATE predictions SET points=$2 WHERE id=$1 AND points IS NULL', [r.id, points]);
        scored.push({ userId: r.user_id, innings: f.innings, over: f.over, cycle, bucket: r.bucket, points, actual: f.runs });
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  if (scored.length && bus) {
    const ch = matchChannel(matchId);
    for (const s of scored) await bus.publish(ch, JSON.stringify({ type: 'prediction_scored', matchId, ...s, resultBucket: bucketOf(s.actual) }));
    const top = (await leaderboard(db, matchId)).slice(0, 20);
    await bus.publish(ch, JSON.stringify({ type: 'leaderboard', matchId, top }));
  }
  return scored;
}

export { notFound };

/** Lifetime totals over EVERY prediction the user made on this match (not just the page returned). */
export async function myTotals(db: Db, matchId: string, userId: string) {
  const { rows } = await db.query<{ total: number; scored: number; exact: number; adjacent: number; points: number }>(
    `SELECT COUNT(*)::int AS total,
            COUNT(points)::int AS scored,
            (COUNT(*) FILTER (WHERE points = 10))::int AS exact,
            (COUNT(*) FILTER (WHERE points = 3))::int AS adjacent,
            COALESCE(SUM(points),0)::int AS points
       FROM predictions WHERE match_id=$1 AND user_id=$2`,
    [matchId, userId],
  );
  const t = rows[0];
  return { ...t, accuracy: t.scored ? Math.round(((t.exact + t.adjacent) / t.scored) * 100) : 0 };
}
