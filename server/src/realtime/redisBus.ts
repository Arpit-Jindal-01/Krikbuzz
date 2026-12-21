import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type { Bus, BusHandler } from './bus.js';

/**
 * Bus over Redis pub/sub so several app instances share one live feed: the instance that drives the
 * simulator (or takes a chat message) publishes, every instance's hub receives and fans out to its own sockets.
 * Pub/sub is at-most-once; the hub detects a seq gap and falls back to database replay (see Hub.onBus).
 */
export class RedisBus implements Bus {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Map<string, Set<BusHandler>>();

  constructor(url: string) {
    this.pub = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: false });
    // A connection in subscriber mode cannot run other commands, so publishing uses its own.
    this.sub = new Redis(url);
    for (const c of [this.pub, this.sub]) c.on('error', (e: Error) => console.error('[redis]', e.message));
    this.sub.on('message', (channel: string, raw: string) => {
      const set = this.handlers.get(channel);
      if (!set) return;
      for (const h of [...set]) {
        try {
          h(raw);
        } catch (e) {
          console.error('[bus] handler error', e);
        }
      }
    });
  }

  async publish(channel: string, raw: string): Promise<void> {
    await this.pub.publish(channel, raw);
  }

  subscribe(channel: string, handler: BusHandler): () => void {
    let set = this.handlers.get(channel);
    if (!set) {
      this.handlers.set(channel, (set = new Set()));
      void this.sub.subscribe(channel).catch((e: Error) => console.error('[redis] subscribe failed', e.message));
    }
    set.add(handler);
    return () => {
      set!.delete(handler);
      if (!set!.size) {
        this.handlers.delete(channel);
        void this.sub.unsubscribe(channel).catch(() => undefined);
      }
    };
  }

  /** Resolves once the subscriber connection is live (tests and boot use this). */
  async ready(): Promise<void> {
    await Promise.all([this.pub.ping(), this.sub.ping()]);
  }

  /** A client on the same Redis for the leader lock. */
  client(): Redis {
    return this.pub;
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

const RENEW = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

/**
 * Single-writer election for the simulator. One instance holds a short-lived lock and drives the match;
 * the others stand by and take over within `ttlMs` if the leader dies. The lock is renewed every ttl/3.
 */
export class Leader {
  readonly id = randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private leading = false;
  private busy = false;

  constructor(
    private readonly redis: Redis,
    private readonly key: string,
    private readonly hooks: { onElected: () => void | Promise<void>; onDemoted: () => void | Promise<void> },
    private readonly ttlMs = 10_000,
  ) {}

  get isLeader() {
    return this.leading;
  }

  start(): void {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), Math.floor(this.ttlMs / 3));
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.leading) {
        const ok = Number(await this.redis.eval(RENEW, 1, this.key, this.id, this.ttlMs)) === 1;
        if (!ok) {
          this.leading = false; // lost the lock (expired, or taken): stop driving immediately
          await this.hooks.onDemoted();
        }
      } else {
        const got = await this.redis.set(this.key, this.id, 'PX', this.ttlMs, 'NX');
        if (got === 'OK') {
          this.leading = true;
          await this.hooks.onElected();
        }
      }
    } catch (e) {
      // Redis unreachable: a leader must not keep driving without being able to prove it still holds the lock.
      console.error('[leader]', (e as Error).message);
      if (this.leading) {
        this.leading = false;
        await this.hooks.onDemoted();
      }
    } finally {
      this.busy = false;
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.leading) {
      this.leading = false;
      await this.redis.eval(RELEASE, 1, this.key, this.id).catch(() => undefined);
    }
  }
}
