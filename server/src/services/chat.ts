import type { AiClient } from '../ai/client.js';
import type { Db } from '../db/index.js';
import { HttpError, badRequest } from '../errors.js';
import { matchChannel, type Bus } from '../realtime/bus.js';
import { moderate } from './moderation.js';
import type { SlidingWindow } from './limiter.js';

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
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

interface Row { id: string; match_id: string; user_id: string; name: string; text: string; created_at: Date }
const toMsg = (r: Row): ChatMessage => ({ id: Number(r.id), matchId: r.match_id, userId: r.user_id, name: r.name, text: r.text, ts: r.created_at.getTime() });

/**
 * Order matters: validate -> rate limit (cheap, protects the model budget) -> moderate -> persist -> broadcast.
 * A blocked message is never stored or broadcast.
 */
export async function postChat(d: ChatDeps, matchId: string, user: { id: string; name: string }, raw: unknown): Promise<ChatMessage> {
  if (typeof raw !== 'string') throw badRequest('text is required', 'validation_error');
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) throw badRequest('Message cannot be empty', 'validation_error');
  if (text.length > MAX_CHAT_LENGTH) throw badRequest(`Messages are limited to ${MAX_CHAT_LENGTH} characters`, 'message_too_long');

  const wait = d.limiter.hit(user.id);
  if (wait > 0) throw new RateLimited(wait);

  const verdict = await moderate(d.ai, text);
  if (!verdict.ok) {
    const why = verdict.reason === 'link' ? 'Links are not allowed in the fan chat.' : verdict.reason === 'spam' ? 'That looks like spam.' : 'Keep it friendly: that message was not sent.';
    throw new HttpError(422, 'message_blocked', why);
  }

  const { rows } = await d.db.query<Row>(
    `WITH ins AS (INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1,$2,$3) RETURNING *)
     SELECT ins.*, u.name FROM ins JOIN users u ON u.id = ins.user_id`,
    [matchId, user.id, text],
  );
  const msg = toMsg(rows[0]);
  if (d.bus) await d.bus.publish(matchChannel(matchId), JSON.stringify({ type: 'chat', ...msg }));
  return msg;
}

/** Newest `limit` messages, oldest first. `before` pages further back. */
export async function listChat(db: Db, matchId: string, opts: { before?: number; limit?: number } = {}): Promise<ChatMessage[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const { rows } = await db.query<Row>(
    `SELECT c.*, u.name FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.match_id=$1 AND ($2::bigint IS NULL OR c.id < $2)
     ORDER BY c.id DESC LIMIT $3`,
    [matchId, opts.before ?? null, limit],
  );
  return rows.reverse().map(toMsg);
}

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
