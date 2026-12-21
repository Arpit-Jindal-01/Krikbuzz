import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import type { Db } from '../db/index.js';
import { seedStatic } from '../seed/index.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';
import { createTestDb } from '../test/helpers.js';
import { isContiguous, listen, seqsOf, TestClient } from '../test/ws-helpers.js';
import { attachWs } from '../ws.js';
import { MemoryBus } from './bus.js';
import { Hub } from './hub.js';

let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let hub: Hub;
let engine: MatchEngine;
let port: number;
const clients: TestClient[] = [];
const connect = (q: string) => {
  const c = new TestClient(port, q);
  clients.push(c);
  return c;
};

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  const bus = new MemoryBus();
  hub = new Hub(db, bus);
  await hub.watchAll();
  hub.start();
  engine = new MatchEngine({ db, bus, matchId: 'demo', ballMs: 5, rng: mulberry32(21) });
  app = await buildApp({ db, engines: new Map([['demo', engine]]), webDist: '/nonexistent' });
  attachWs(app.server, hub);
  port = await listen(app);
});
afterAll(async () => {
  clients.forEach((c) => c.close());
  engine.stop();
  await hub.close();
  await app.close();
  await close();
});

describe('WebSocket hub', () => {
  it('sends hello, then live balls with strictly increasing integer seq', async () => {
    const c = connect('matchId=demo');
    await c.until(() => c.msgs.some((m) => m.type === 'hello'));
    expect(c.msgs[0]).toMatchObject({ type: 'hello', matchId: 'demo', lastSeq: 0 });
    await engine.skip(5);
    await c.until(() => c.balls.length >= 5);
    const seqs = seqsOf(c.balls);
    expect(seqs).toEqual([1, 2, 3, 4, 5]);
    expect(c.balls[0]).toMatchObject({ type: 'ball', matchId: 'demo', score: { runs: expect.any(Number) } });
    expect(Number.isInteger(c.balls[0].seq)).toBe(true);
    expect(c.balls[0].ts).toBeTypeOf('number');
  });

  it('since=N replays every missed ball in order, before live ones', async () => {
    const c = connect('matchId=demo&since=2');
    await c.until(() => c.balls.length >= 3);
    expect(seqsOf(c.balls).slice(0, 3)).toEqual([3, 4, 5]);
    await engine.skip(2);
    await c.until(() => c.balls.length >= 5);
    expect(seqsOf(c.balls)).toEqual([3, 4, 5, 6, 7]);
  });

  it('since=0 replays full history; since=lastSeq replays nothing', async () => {
    const all = connect('matchId=demo&since=0');
    await all.until(() => all.balls.length >= 7);
    expect(seqsOf(all.balls)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const none = connect('matchId=demo&since=7');
    await none.until(() => none.msgs.some((m) => m.type === 'hello'));
    await new Promise((r) => setTimeout(r, 100));
    expect(none.balls).toHaveLength(0);
  });

  it('a client that drops and reconnects with its last seq misses nothing', async () => {
    const first = connect('matchId=demo&since=0');
    await first.until(() => first.balls.length >= 7);
    await engine.skip(3);
    await first.until(() => first.balls.length >= 10);
    const lastSeen = seqsOf(first.balls).at(-1)!;
    first.close();
    await first.until(() => first.closed);

    await engine.skip(12); // fans offline for 12 balls
    const second = connect(`matchId=demo&since=${lastSeen}`);
    await second.until(() => second.balls.length >= 12);
    await engine.skip(3); // live after replay
    await second.until(() => second.balls.length >= 15);

    const got = seqsOf(second.balls);
    expect(got[0]).toBe(lastSeen + 1);
    expect(isContiguous(got)).toBe(true);
    expect(new Set(got).size).toBe(got.length);
    expect(got.at(-1)).toBe(lastSeen + 15);
  });

  it('reconnecting while balls are streaming never gaps or duplicates (replay/live race)', async () => {
    engine.resume(); // 5ms per ball: ~200 balls/s
    for (let round = 0; round < 6; round++) {
      const c = connect('matchId=demo&since=0');
      await c.until(() => c.balls.length >= 60, 8000);
      c.close();
      const seqs = seqsOf(c.balls);
      expect(isContiguous(seqs)).toBe(true);
      expect(seqs[0]).toBe(1);
      expect(new Set(seqs).size).toBe(seqs.length);
    }
    engine.pause();
  });

  it('every connected fan receives every ball (fan-out)', async () => {
    const fans = Array.from({ length: 25 }, () => connect('matchId=demo'));
    await Promise.all(fans.map((f) => f.until(() => f.msgs.some((m) => m.type === 'hello'))));
    await engine.skip(10);
    await Promise.all(fans.map((f) => f.until(() => f.balls.length >= 10)));
    // Every fan must end up with the same sequence (compare from the highest first-seq, in case a stray ball landed before connect).
    const start = Math.max(...fans.map((f) => (f.balls[0].seq ?? 0)));
    const view = (f: (typeof fans)[number]) => seqsOf(f.balls).filter((q) => q >= start);
    const reference = view(fans[0]);
    expect(reference.length).toBeGreaterThanOrEqual(1);
    for (const f of fans) expect(view(f)).toEqual(reference);
  });

  it('new connections get the current phase', async () => {
    await engine.skip(2);
    const c = connect('matchId=demo');
    await c.until(() => c.msgs.some((m) => m.type === 'phase'));
    expect(c.msgs.find((m) => m.type === 'phase')).toMatchObject({ type: 'phase', state: 'open' });
  });

  it('reports presence', async () => {
    const c = connect('matchId=demo');
    await c.until(() => c.msgs.some((m) => m.type === 'presence'), 4000);
    expect(c.msgs.find((m) => m.type === 'presence')!.count).toBeGreaterThanOrEqual(1);
  });

  it('rejects unknown matches and bad since values', async () => {
    const a = connect('matchId=nope');
    await a.until(() => a.closed);
    expect(a.msgs[0]).toMatchObject({ type: 'error', code: 'match_not_found' });
    const b = connect('matchId=demo&since=abc');
    await b.until(() => b.closed);
    expect(b.msgs[0]).toMatchObject({ type: 'error', code: 'invalid_since' });
  });

  it('answers a ping sent the instant the socket opens (no dropped early messages)', async () => {
    for (let i = 0; i < 10; i++) {
      const c = connect('matchId=demo');
      c.ws.on('open', () => c.ws.send(JSON.stringify({ type: 'ping', t: i })));
      await c.until(() => c.msgs.some((m) => m.type === 'pong'));
      expect(c.msgs.find((m) => m.type === 'pong')).toMatchObject({ t: i, s: expect.any(Number) });
    }
  });

  it('answers client ping', async () => {
    const c = connect('matchId=demo');
    await c.until(() => c.msgs.some((m) => m.type === 'hello'));
    c.ws.send(JSON.stringify({ type: 'ping', t: 7 }));
    await c.until(() => c.msgs.some((m) => m.type === 'pong'));
    expect(c.msgs.find((m) => m.type === 'pong')).toMatchObject({ t: 7 });
  });
});
