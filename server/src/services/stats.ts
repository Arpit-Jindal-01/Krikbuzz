import type { Db } from '../db/index.js';

export interface Achievement { id: string; title: string; description: string; unlocked: boolean }
export interface HistoryItem { matchId: string; cycle: number; innings: number; over: number; bucket: string; points: number; at: number }
export interface MyStats {
  points: number;
  /** Competition rank among everyone with at least one scored prediction; null until you have one. */
  rank: number | null;
  fans: number;
  accuracy: number;
  scored: number;
  exact: number;
  adjacent: number;
  predictions: number;
  matches: number;
  bestStreak: number;
  history: HistoryItem[];
  achievements: Achievement[];
}

/** Longest run of consecutive scored predictions that earned points. */
export function bestStreak(points: number[]): number {
  let best = 0;
  let cur = 0;
  for (const p of points) {
    cur = p > 0 ? cur + 1 : 0;
    best = Math.max(best, cur);
  }
  return best;
}

export function achievementsOf(s: Pick<MyStats, 'predictions' | 'scored' | 'exact' | 'rank' | 'bestStreak' | 'points'>, chats: number): Achievement[] {
  const list: [string, string, string, boolean][] = [
    ['first_call', 'First call', 'Make your first prediction', s.predictions >= 1],
    ['on_the_board', 'On the board', 'Score your first points', s.points > 0],
    ['bullseye', 'Bullseye', 'Nail an over exactly (+10)', s.exact >= 1],
    ['hot_streak', 'Hot streak', 'Earn points 3 overs in a row', s.bestStreak >= 3],
    ['regular', 'Regular', 'Get 10 predictions scored', s.scored >= 10],
    ['top_five', 'Top 5', 'Reach the top 5 of the leaderboard', s.points > 0 && s.rank != null && s.rank <= 5],
    ['chatterbox', 'Chatterbox', 'Say something in the Fan Zone', chats >= 1],
  ];
  return list.map(([id, title, description, unlocked]) => ({ id, title, description, unlocked }));
}

export async function myStats(db: Db, userId: string): Promise<MyStats> {
  const { rows: agg } = await db.query<{ predictions: string; scored: string; points: string; exact: string; adjacent: string; matches: string }>(
    `SELECT count(*) AS predictions,
            count(points) AS scored,
            coalesce(sum(points),0) AS points,
            count(*) FILTER (WHERE points = 10) AS exact,
            count(*) FILTER (WHERE points = 3) AS adjacent,
            count(DISTINCT match_id) AS matches
     FROM predictions WHERE user_id=$1`,
    [userId],
  );
  const a = agg[0];
  const scored = Number(a.scored);
  const points = Number(a.points);
  const { rows: seq } = await db.query<{ points: number }>('SELECT points FROM predictions WHERE user_id=$1 AND points IS NOT NULL ORDER BY created_at, id', [userId]);
  const { rows: hist } = await db.query<{ match_id: string; cycle: number; innings: number; over: number; bucket: string; points: number; created_at: Date }>(
    'SELECT match_id, cycle, innings, over, bucket, points, created_at FROM predictions WHERE user_id=$1 AND points IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 10',
    [userId],
  );
  let rank: number | null = null;
  let fans = 0;
  if (scored > 0) {
    const { rows: r } = await db.query<{ better: string; total: string }>(
      `WITH t AS (SELECT user_id, sum(points) AS pts, count(*) FILTER (WHERE points = 10) AS ex FROM predictions WHERE points IS NOT NULL GROUP BY user_id)
       SELECT count(*) FILTER (WHERE pts > $1 OR (pts = $1 AND ex > $2)) AS better, count(*) AS total FROM t`,
      [points, Number(a.exact)],
    );
    rank = Number(r[0].better) + 1;
    fans = Number(r[0].total);
  }
  const { rows: c } = await db.query<{ n: string }>('SELECT count(*) AS n FROM chat_messages WHERE user_id=$1', [userId]);
  const base = {
    points, rank, fans, scored,
    accuracy: scored ? Math.round(((Number(a.exact) + Number(a.adjacent)) / scored) * 100) : 0,
    exact: Number(a.exact), adjacent: Number(a.adjacent), predictions: Number(a.predictions), matches: Number(a.matches),
    bestStreak: bestStreak(seq.map((x) => x.points)),
  };
  return {
    ...base,
    history: hist.map((h) => ({ matchId: h.match_id, cycle: h.cycle, innings: h.innings, over: h.over, bucket: h.bucket, points: h.points, at: h.created_at.getTime() })),
    achievements: achievementsOf(base, Number(c[0].n)),
  };
}
