import { webpush } from './webpushLib.js';
import type { Config } from '../config.js';
import type { Db } from '../db/index.js';
import type { WireBall } from './balls.js';

export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }
export type Sender = (sub: PushSub, payload: string) => Promise<unknown>;

const MAX_PER_USER = 5;
const MIN_GAP_MS = 15_000; // at most one wicket push per match every 15s
const CONCURRENCY = 20;

export class PushService {
  private lastSent = new Map<string, number>();
  private readonly send: Sender;

  constructor(
    private readonly db: Db,
    private readonly vapid: Config['vapid'],
    sender?: Sender,
  ) {
    if (vapid) webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    this.send = sender ?? ((sub, payload) => webpush.sendNotification(sub, payload, { TTL: 60, urgency: 'high' }));
  }

  get enabled() {
    return !!this.vapid;
  }
  get publicKey() {
    return this.vapid?.publicKey ?? null;
  }

  async subscribe(userId: string, sub: PushSub): Promise<void> {
    // One endpoint belongs to one browser profile: re-subscribing moves it to the current user.
    await this.db.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`,
      [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth],
    );
    // Keep each user to their newest few devices.
    await this.db.query(
      `DELETE FROM push_subscriptions WHERE user_id=$1 AND id NOT IN
         (SELECT id FROM push_subscriptions WHERE user_id=$1 ORDER BY id DESC LIMIT ${MAX_PER_USER})`,
      [userId],
    );
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.db.query('DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2', [userId, endpoint]);
  }

  async has(userId: string, endpoint: string): Promise<boolean> {
    const { rowCount } = await this.db.query('SELECT 1 FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2', [userId, endpoint]);
    return !!rowCount;
  }

  /** Called for every committed ball; only wickets send. Never throws: pushing must not disturb the feed. */
  async notifyWicket(b: WireBall, now = Date.now()): Promise<number> {
    if (!this.enabled || !b.wicket) return 0;
    if (now - (this.lastSent.get(b.matchId) ?? 0) < MIN_GAP_MS) return 0;
    this.lastSent.set(b.matchId, now);
    const payload = JSON.stringify({
      title: 'WICKET!',
      body: `${b.wicket.playerOut} is out. ${b.score.runs}/${b.score.wkts} after ${b.score.overs} overs.`,
      tag: `wicket-${b.matchId}`,
      url: '/',
    });
    try {
      const { rows } = await this.db.query<{ endpoint: string; p256dh: string; auth: string }>('SELECT endpoint, p256dh, auth FROM push_subscriptions');
      let sent = 0;
      const dead: string[] = [];
      for (let i = 0; i < rows.length; i += CONCURRENCY) {
        await Promise.all(rows.slice(i, i + CONCURRENCY).map(async (r) => {
          try {
            await this.send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload);
            sent++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) dead.push(r.endpoint); // the browser unsubscribed
          }
        }));
      }
      if (dead.length) await this.db.query('DELETE FROM push_subscriptions WHERE endpoint = ANY($1)', [dead]);
      return sent;
    } catch (e) {
      console.error('[push]', (e as Error).message);
      return 0;
    }
  }
}
