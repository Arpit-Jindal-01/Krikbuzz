import type { AiClient } from '../ai/client.js';
import type { Db } from '../db/index.js';
import { HttpError, badRequest } from '../errors.js';
import { matchChannel, type Bus } from '../realtime/bus.js';
import { moderate } from './moderation.js';
import type { SlidingWindow } from './limiter.js';

export const MSG_REACTIONS = ['like', 'fire', 'wow'] as const;
export type MsgReaction = (typeof MSG_REACTIONS)[number];
export interface SupporterTeam { id: string; name: string; short: string; color: string }

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
  /** The author's favourite team (their supporter badge), if they picked one. */
  team: SupporterTeam | null;
  /** Root message this one replies to (threads are one level deep). */
  replyTo: number | null;
  replies: number;
  reactions: Record<MsgReaction, number>;
  /** Reactions the requesting user has added (only when the request was authenticated). */
  mine: MsgReaction[];
}

export const MAX_CHAT_LENGTH = 280;

export class RateLimited extends HttpError {
  constructor(public retryAfterMs: number) {
    super(429, 'rate_limited', 'You are sending messages too fast. Take a breath and try again.');
  }
}

export interface ChatDeps {
  db: Db;
  bus: Bus | null;
  ai: AiClient;
  limiter: SlidingWindow;
}

interface Row {
  id: string; match_id: string; user_id: string; name: string; text: string; created_at: Date; reply_to: string | null;
  team_id: string | null; team_name: string | null; team_short: string | null; team_color: string | null;
  replies: number; r_like: number; r_fire: number; r_wow: number; mine: MsgReaction[] | null;
}
const toMsg = (r: Row): ChatMessage => ({
  id: Number(r.id), matchId: r.match_id, userId: r.user_id, name: r.name, text: r.text, ts: r.created_at.getTime(),
  team: r.team_id ? { id: r.team_id, name: r.team_name!, short: r.team_short!, color: r.team_color! } : null,
  replyTo: r.reply_to == null ? null : Number(r.reply_to),
  replies: r.replies, reactions: { like: r.r_like, fire: r.r_fire, wow: r.r_wow }, mine: r.mine ?? [],
});

/** Shared SELECT: author, supporter badge, reply count, reaction counts and (for a viewer) their own reactions. `$1` is always the viewer id or null. */
const BASE = `SELECT c.id, c.match_id, c.user_id, c.text, c.created_at, c.reply_to, u.name,
    t.id AS team_id, t.name AS team_name, t.short AS team_short, t.color AS team_color,
    (SELECT COUNT(*)::int FROM chat_messages r WHERE r.reply_to = c.id) AS replies,
    (SELECT COUNT(*)::int FROM chat_reactions x WHERE x.message_id = c.id AND x.kind = 'like') AS r_like,
    (SELECT COUNT(*)::int FROM chat_reactions x WHERE x.message_id = c.id AND x.kind = 'fire') AS r_fire,
    (SELECT COUNT(*)::int FROM chat_reactions x WHERE x.message_id = c.id AND x.kind = 'wow') AS r_wow,
    CASE WHEN $1::uuid IS NULL THEN NULL ELSE ARRAY(SELECT x.kind FROM chat_reactions x WHERE x.message_id = c.id AND x.user_id = $1::uuid) END AS mine
  FROM chat_messages c JOIN users u ON u.id = c.user_id LEFT JOIN teams t ON t.id = u.fav_team`;

export async function getMessage(db: Db, id: number, viewer: string | null = null): Promise<ChatMessage | null> {
  const { rows } = await db.query<Row>(`${BASE} WHERE c.id = $2`, [viewer, id]);
  return rows[0] ? toMsg(rows[0]) : null;
}

/**
 * Order matters: validate -> rate limit (cheap, protects the model budget) -> moderate -> persist -> broadcast.
 * A blocked message is never stored or broadcast.
 */
export async function postChat(d: ChatDeps, matchId: string, user: { id: string; name: string }, raw: unknown, replyToRaw?: unknown): Promise<ChatMessage> {
  if (typeof raw !== 'string') throw badRequest('text is required', 'validation_error');
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) throw badRequest('Message cannot be empty', 'validation_error');
  if (text.length > MAX_CHAT_LENGTH) throw badRequest(`Messages are limited to ${MAX_CHAT_LENGTH} characters`, 'message_too_long');

  let replyTo: number | null = null;
  if (replyToRaw != null) {
    if (!Number.isInteger(replyToRaw)) throw badRequest('replyTo must be a message id', 'validation_error');
    // Threads are one level deep: replying to a reply attaches to its root.
    const { rows: t } = await d.db.query<{ id: string; reply_to: string | null }>('SELECT id, reply_to FROM chat_messages WHERE id=$1 AND match_id=$2', [replyToRaw, matchId]);
    if (!t[0]) throw badRequest('The message you are replying to no longer exists', 'reply_target_missing');
    replyTo = Number(t[0].reply_to ?? t[0].id);
  }

  const wait = d.limiter.hit(user.id);
  if (wait > 0) throw new RateLimited(wait);

  const verdict = await moderate(d.ai, text);
  if (!verdict.ok) {
    const why = verdict.reason === 'link' ? 'Links are not allowed in the fan chat.' : verdict.reason === 'spam' ? 'That looks like spam.' : 'Keep it friendly: that message was not sent.';
    throw new HttpError(422, 'message_blocked', why);
  }

  const { rows: ins } = await d.db.query<{ id: string }>('INSERT INTO chat_messages (match_id, user_id, text, reply_to) VALUES ($1,$2,$3,$4) RETURNING id', [matchId, user.id, text, replyTo]);
  const msg = (await getMessage(d.db, Number(ins[0].id)))!;
  msg.mine = [];
  if (d.bus) await d.bus.publish(matchChannel(matchId), JSON.stringify({ type: 'chat', ...msg }));
  return msg;
}

/**
 * Newest `limit` top-level messages, oldest first. `before` pages further back; `topic` keeps only messages matching
 * that topic's pattern. Replies are fetched per thread with `listReplies`.
 */
export async function listChat(db: Db, matchId: string, opts: { before?: number; limit?: number; topic?: string; viewer?: string | null } = {}): Promise<ChatMessage[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const { rows } = await db.query<Row>(
    `${BASE}
     WHERE c.match_id=$2 AND c.reply_to IS NULL AND ($3::bigint IS NULL OR c.id < $3) AND ($5::text IS NULL OR c.text ~* $5)
     ORDER BY c.id DESC LIMIT $4`,
    [opts.viewer ?? null, matchId, opts.before ?? null, limit, opts.topic ?? null],
  );
  return rows.reverse().map(toMsg);
}

export async function listReplies(db: Db, matchId: string, rootId: number, viewer: string | null = null): Promise<ChatMessage[]> {
  const { rows } = await db.query<Row>(`${BASE} WHERE c.match_id=$2 AND c.reply_to=$3 ORDER BY c.id ASC LIMIT 100`, [viewer, matchId, rootId]);
  return rows.map(toMsg);
}

/** Toggle one reaction on a message; returns the fresh counts and publishes them to the match room. */
export async function toggleReaction(d: { db: Db; bus: Bus | null }, matchId: string, userId: string, messageId: number, kind: MsgReaction) {
  const { rows: m } = await d.db.query('SELECT 1 FROM chat_messages WHERE id=$1 AND match_id=$2', [messageId, matchId]);
  if (!m.length) throw notFoundMsg();
  const del = await d.db.query('DELETE FROM chat_reactions WHERE message_id=$1 AND user_id=$2 AND kind=$3', [messageId, userId, kind]);
  const on = !del.rowCount;
  if (on) await d.db.query('INSERT INTO chat_reactions (message_id, user_id, kind) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [messageId, userId, kind]);
  const msg = (await getMessage(d.db, messageId, userId))!;
  if (d.bus) await d.bus.publish(matchChannel(matchId), JSON.stringify({ type: 'chat_reaction', matchId, messageId, reactions: msg.reactions }));
  return { reactions: msg.reactions, mine: msg.mine, on };
}
const notFoundMsg = () => new HttpError(404, 'message_not_found', 'Message not found');

/* ---------------------------------------------------------------------------------------------- */

export const REACTION_KINDS = ['fire', 'bolt', 'wow'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

/**
 * Taps are counted, not forwarded: one `reactions` broadcast per second per match with the deltas.
 * Cost is O(matches), not O(taps x fans). Under overload the web client drops these first (cut-first).
 */
export class ReactionAggregator {
  private pending = new Map<string, Record<ReactionKind, number>>();
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly bus: Bus | null) {}

  add(matchId: string, kind: ReactionKind, n: number): void {
    const cur = this.pending.get(matchId) ?? { fire: 0, bolt: 0, wow: 0 };
    cur[kind] += n;
    this.pending.set(matchId, cur);
  }

  flush(): void {
    for (const [matchId, c] of this.pending) {
      if (this.bus && (c.fire || c.bolt || c.wow)) void this.bus.publish(matchChannel(matchId), JSON.stringify({ type: 'reactions', matchId, ...c }));
    }
    this.pending.clear();
  }

  start(everyMs = 1000): void {
    if (!this.timer) this.timer = setInterval(() => this.flush(), everyMs).unref();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
