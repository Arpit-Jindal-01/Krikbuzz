import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { buildApp } from '../app.js';
import type { Db } from '../db/index.js';
import { seedStatic } from '../seed/index.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';
import { createTestDb } from '../test/helpers.js';
import { isContiguous, listen, seqsOf, TestClient } from '../test/ws-helpers.js';
import { attachWs } from '../ws.js';
import { Hub } from './hub.js';
import { Leader, RedisBus } from './redisBus.js';

/** Needs a Redis: REDIS_URL=redis://localhost:6379 npm test. Skipped otherwise (CI starts one). */
const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
const d = describe.skipIf(!REDIS_URL);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

d('Redis bus (multi-instance)', () => {
  let db: Db;
  let close: () => Promise<void>;
  const toClose: (() => Promise<unknown> | unknown)[] = [];
  const clients: TestClient[] = [];

  beforeAll(async () => {
    const t = await createTestDb();
    db = t.db;
    close = t.close;
    await seedStatic(db);
  });
  afterAll(async () => {
    clients.forEach((c) => c.close());
    for (const f of toClose.reverse()) await f();
    await close();
  });

  const instance = async () => {
    const bus = new RedisBus(REDIS_URL!);
    await bus.ready();
    const hub = new Hub(db, bus);
    await hub.watchAll();
    hub.start();
    const app: FastifyInstance = await buildApp({ db, bus, webDist: '/nonexistent' });
    attachWs(app.server, hub);
    const port = await listen(app);
    toClose.push(async () => { await hub.close(); await app.close(); await bus.close(); });
    return { bus, hub, app, port };
  };

  it('delivers a publish on one connection to a subscriber on another', async () => {
    const a = new RedisBus(REDIS_URL!);
    const b = new RedisBus(REDIS_URL!);
    toClose.push(() => a.close(), () => b.close());
    await Promise.all([a.ready(), b.ready()]);
    const got: string[] = [];
    const off = b.subscribe('t:chan', (m) => got.push(m));
    await wait(100);
    await a.publish('t:chan', 'one');
    await a.publish('t:chan', 'two');
    await wait(150);
    expect(got).toEqual(['one', 'two']);
    off();
    await wait(50);
    await a.publish('t:chan', 'three');
    await wait(100);
    expect(got).toEqual(['one', 'two']);
  });

  it('a fan connected to instance B receives every ball produced by instance A, gaplessly', async () => {
    const A = await instance();
    const B = await instance();
    const engine = new MatchEngine({ db, bus: A.bus, matchId: 'demo', ballMs: 5, rng: mulberry32(3) });
    toClose.push(() => engine.stop());

    const onB = new TestClient(B.port, 'matchId=demo');
    clients.push(onB);
    await onB.until(() => onB.msgs.some((m) => m.type === 'hello'));
    await engine.skip(12); // simulator runs only on A
    await onB.until(() => onB.balls.length >= 12);
    expect(seqsOf(onB.balls)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));

    // Reconnect to B with since: replay comes from B's ring (filled over Redis), then live continues.
    const again = new TestClient(B.port, 'matchId=demo&since=6');
    clients.push(again);
    await again.until(() => again.balls.length >= 6);
    await engine.skip(4);
    await again.until(() => again.balls.length >= 10);
    const seqs = seqsOf(again.balls);
    expect(seqs[0]).toBe(7);
    expect(isContiguous(seqs)).toBe(true);
  });

  it('a lost pub/sub message makes the hub drop clients so they replay from the database', async () => {
    const B = await instance();
    const pub = new Redis(REDIS_URL!);
    toClose.push(() => pub.quit());
    const last = (await db.query<{ last_seq: number }>('SELECT last_seq FROM matches WHERE id=$1', ['demo'])).rows[0].last_seq;
    const c = new TestClient(B.port, 'matchId=demo');
    clients.push(c);
    await c.until(() => c.msgs.some((m) => m.type === 'hello'));
    // Publish seq last+5: the instance never saw last+1..last+4.
    await pub.publish('match:demo', JSON.stringify({ type: 'ball', seq: last + 5, matchId: 'demo' }));
    await c.until(() => c.closed);
    expect(c.closed).toBe(true);
  });

  it('only one leader at a time, and a standby takes over when the leader stops', async () => {
    const r = new Redis(REDIS_URL!);
    toClose.push(() => r.quit());
    const key = `t:leader:${Date.now()}`;
    const events: string[] = [];
    const mk = (name: string) => new Leader(r, key, { onElected: () => { events.push(`${name}+`); }, onDemoted: () => { events.push(`${name}-`); } }, 600);
    const l1 = mk('a');
    const l2 = mk('b');
    l1.start();
    await wait(50);
    l2.start();
    await wait(300);
    expect([l1.isLeader, l2.isLeader].filter(Boolean)).toHaveLength(1);
    expect(l1.isLeader).toBe(true);
    await l1.stop(); // graceful release
    await wait(500);
    expect(l2.isLeader).toBe(true);
    expect(events).toEqual(['a+', 'b+']);
    await l2.stop();
  });

  it('a leader that loses its lock steps down', async () => {
    const r = new Redis(REDIS_URL!);
    toClose.push(() => r.quit());
    const key = `t:leader2:${Date.now()}`;
    const events: string[] = [];
    const l = new Leader(r, key, { onElected: () => { events.push('+'); }, onDemoted: () => { events.push('-'); } }, 600);
    l.start();
    await wait(100);
    expect(l.isLeader).toBe(true);
    await r.set(key, 'someone-else'); // lock stolen
    await wait(400);
    expect(l.isLeader).toBe(false);
    expect(events).toEqual(['+', '-']);
    await l.stop();
  });
});
