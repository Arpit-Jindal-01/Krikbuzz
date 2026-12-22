import type { Db } from '../db/index.js';

export interface Topic { id: string; label: string; pattern: string }

const STATIC_TOPICS: Topic[] = [
  { id: 'six', label: '#Six', pattern: '(\\msix(es)?\\M|6 runs)' },
  { id: 'wicket', label: '#Wicket', pattern: '\\m(wicket|wickets|bowled|lbw|stumped|dismissed|run.?out)\\M' },
  { id: 'lastover', label: '#LastOver', pattern: '(last over|final over|death over)' },
  { id: 'bighit', label: '#BigHit', pattern: '\\m(four|fours|boundary|boundaries|big hit|smashed|smash|monster|massive)\\M' },
  { id: 'prediction', label: '#MatchPrediction', pattern: '(predict|prediction|\\mguess)' },
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Topics are matched against message text on the server, so counts and filters always agree. */
export async function topicsFor(db: Db, matchId: string): Promise<Topic[]> {
  const { rows } = await db.query<{ id: string; name: string; short: string }>(
    'SELECT t.id, t.name, t.short FROM matches m JOIN teams t ON t.id IN (m.team_a, m.team_b) WHERE m.id=$1 ORDER BY t.id', [matchId]);
  const teams: Topic[] = rows.map((t) => ({ id: t.short.toLowerCase(), label: `#${t.name.replace(/\s+/g, '')}`, pattern: `\\m(${esc(t.name.toLowerCase())}|${esc(t.short.toLowerCase())})\\M` }));
  return [...teams, ...STATIC_TOPICS];
}

export async function topicCounts(db: Db, matchId: string) {
  const topics = await topicsFor(db, matchId);
  const sel = topics.map((_, i) => `(COUNT(*) FILTER (WHERE text ~* $${i + 2}))::int AS c${i}`).join(', ');
  const { rows } = await db.query<Record<string, number>>(`SELECT ${sel} FROM chat_messages WHERE match_id=$1`, [matchId, ...topics.map((t) => t.pattern)]);
  return topics.map((t, i) => ({ id: t.id, label: t.label, count: rows[0][`c${i}`] ?? 0 }));
}

const TEAM_COLS = `t.id AS team_id, t.name AS team_name, t.short AS team_short, t.color AS team_color`;
const team = (r: { team_id: string | null; team_name: string | null; team_short: string | null; team_color: string | null }) =>
  r.team_id ? { id: r.team_id, name: r.team_name!, short: r.team_short!, color: r.team_color! } : null;

/**
 * Community points are separate from prediction points: 1 per message or reply posted, plus 1 per
 * reaction other fans gave that message.
 */
export async function topFans(db: Db, matchId: string, limit = 10) {
  const { rows } = await db.query(
    `SELECT u.id AS "userId", u.name, ${TEAM_COLS},
            COUNT(c.id)::int AS contributions,
            COALESCE(SUM((SELECT COUNT(*) FROM chat_reactions x WHERE x.message_id = c.id AND x.user_id <> c.user_id)),0)::int AS received
       FROM chat_messages c JOIN users u ON u.id = c.user_id LEFT JOIN teams t ON t.id = u.fav_team
      WHERE c.match_id=$1 GROUP BY u.id, u.name, t.id, t.name, t.short, t.color`,
    [matchId],
  );
  const ranked = rows
    .map((r) => ({ userId: r.userId as string, name: r.name as string, team: team(r), contributions: r.contributions as number, points: (r.contributions as number) + (r.received as number) }))
    .sort((a, b) => b.points - a.points || b.contributions - a.contributions || a.name.localeCompare(b.name))
    .slice(0, limit);
  let rank = 0;
  let prev: number | null = null;
  return ranked.map((r, i) => { if (prev !== r.points) rank = i + 1; prev = r.points; return { rank, ...r }; });
}

/** Fans who posted or reacted in the last 15 minutes. "Online" means active in the last 3. */
export async function activeFans(db: Db, matchId: string, limit = 12) {
  const { rows } = await db.query(
    `SELECT u.id AS "userId", u.name, ${TEAM_COLS}, a.last
       FROM (SELECT user_id, MAX(at) AS last FROM (
               SELECT user_id, created_at AS at FROM chat_messages WHERE match_id=$1
               UNION ALL
               SELECT x.user_id, x.created_at FROM chat_reactions x JOIN chat_messages m ON m.id = x.message_id WHERE m.match_id=$1
             ) e WHERE at > now() - interval '15 minutes' GROUP BY user_id) a
       JOIN users u ON u.id = a.user_id LEFT JOIN teams t ON t.id = u.fav_team
      ORDER BY a.last DESC LIMIT $2`,
    [matchId, limit],
  );
  return rows.map((r) => ({ userId: r.userId as string, name: r.name as string, team: team(r), online: Date.now() - new Date(r.last as string).getTime() < 3 * 60_000 }));
}

/** Supporter counts per team plus each community's share of this match's chat. */
export async function supporters(db: Db, matchId: string) {
  const { rows } = await db.query(
    `SELECT t.id, t.name, t.short, t.color,
            (SELECT COUNT(*) FROM users u WHERE u.fav_team = t.id)::int AS fans,
            (SELECT COUNT(*) FROM chat_messages c JOIN users u ON u.id = c.user_id WHERE c.match_id=$1 AND u.fav_team = t.id)::int AS messages
       FROM teams t ORDER BY fans DESC, messages DESC, t.name`,
    [matchId],
  );
  return rows as { id: string; name: string; short: string; color: string; fans: number; messages: number }[];
}

export async function publicProfile(db: Db, userId: string) {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.created_at AS "joinedAt", ${TEAM_COLS} FROM users u LEFT JOIN teams t ON t.id = u.fav_team WHERE u.id=$1`, [userId]);
  if (!rows[0]) return null;
  const r = rows[0];
  const { rows: c } = await db.query(
    `SELECT COUNT(*)::int AS messages,
            COALESCE(SUM((SELECT COUNT(*) FROM chat_reactions x WHERE x.message_id = c.id AND x.user_id <> c.user_id)),0)::int AS received
       FROM chat_messages c WHERE c.user_id=$1`, [userId]);
  const { rows: p } = await db.query(
    `SELECT COUNT(*)::int AS total, COUNT(points)::int AS scored, COALESCE(SUM(points),0)::int AS points,
            (COUNT(*) FILTER (WHERE points IN (3,10)))::int AS hits FROM predictions WHERE user_id=$1`, [userId]);
  return {
    userId: r.id as string, name: r.name as string, joinedAt: r.joinedAt as string, team: team(r),
    community: { messages: c[0].messages as number, points: (c[0].messages as number) + (c[0].received as number) },
    predictions: { total: p[0].total as number, points: p[0].points as number, accuracy: p[0].scored ? Math.round((p[0].hits / p[0].scored) * 100) : 0 },
  };
}
