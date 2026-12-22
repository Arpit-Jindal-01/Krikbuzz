import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { predictionPoints, type Bucket } from '@krik/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { Db } from '../db/index.js';
import { MemoryBus, matchChannel } from '../realtime/bus.js';
import { seedStatic } from '../seed/index.js';
import { rankRows, scoreFinished } from '../services/predictions.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let db: Db;
let close: () => Promise<void>;
let engine: MatchEngine;
const bus = new MemoryBus();
const published: { type: string; [k: string]: unknown }[] = [];
const tokens: Record<string, string> = {};
const config = loadConfig({ JWT_SECRET: 's' });

const post = (token: string | undefined, payload: unknown, id = 'demo') =>
  app.inject({ method: 'POST', url: `/api/matches/${id}/predictions`, payload: payload as object, headers: token ? { authorization: `Bearer ${token}` } : {} });
const get = (url: string, token?: string) => app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  bus.subscribe(matchChannel('demo'), (raw) => published.push(JSON.parse(raw)));
  engine = new MatchEngine({
    db, bus, matchId: 'demo', ballMs: 0, rng: mulberry32(7),
    onBall: (b) => scoreFinished(db, bus, 'demo', b.cycle).then(() => undefined),
  });
  app = await buildApp({ db, config, engines: new Map([['demo', engine]]), webDist: '/nonexistent' });
  for (const n of ['a', 'b', 'c', 'd']) {
    const r = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `${n}@x.test`, password: 'password123', name: `Fan ${n.toUpperCase()}` } });
    tokens[n] = r.json().token;
  }
});
afterAll(async () => {
  engine.stop();
  await app.close();
  await close();
});

describe('predictions', () => {
  it('rejects anonymous and malformed requests', async () => {
    await engine.skip(0); // starts the cycle: over 0 is open before any ball
    expect((await post(undefined, { innings: 1, over: 0, bucket: '0-5' })).statusCode).toBe(401);
    const bad = await post(tokens.a, { innings: 1, over: 0, bucket: '12-20' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ code: 'validation_error' });
    expect((await post(tokens.a, { innings: 1, over: 0, bucket: '0-5' }, 'nope')).statusCode).toBe(404);
  });

  it('only the open over is predictable (400 for others)', async () => {
    const r = await post(tokens.a, { innings: 1, over: 4, bucket: '0-5' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ code: 'not_upcoming_over' });
  });

  it('accepts one prediction per user per over: duplicate is 409', async () => {
    expect(engine.openOver()).toMatchObject({ innings: 1, over: 0 });
    const buckets: Bucket[] = ['0-5', '6-10', '11+'];
    for (const [i, n] of ['a', 'b', 'c'].entries()) {
      const r = await post(tokens[n], { innings: 1, over: 0, bucket: buckets[i] });
      expect(r.statusCode).toBe(201);
    }
    const dup = await post(tokens.a, { innings: 1, over: 0, bucket: '11+' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ code: 'duplicate_prediction' });
    const mine = (await get('/api/matches/demo/predictions/me', tokens.a)).json();
    expect(mine.predictions).toHaveLength(1);
    expect(mine.predictions[0]).toMatchObject({ bucket: '0-5', points: null });
  });

  it('hides the split while open, shows it once the over locks', async () => {
    const before = (await get('/api/matches/demo/crowd')).json();
    expect(before.open).toMatchObject({ over: 0, total: 3 });
    expect(before.open.buckets).toBeUndefined();

    await engine.skip(1); // first ball of over 0: locks it, opens over 1
    const after = (await get('/api/matches/demo/crowd')).json();
    expect(after.current).toMatchObject({ over: 0, total: 3, buckets: { '0-5': 1, '6-10': 1, '11+': 1 } });
    expect(after.open).toMatchObject({ over: 1, total: 0 });
  });

  it('423 once the over has started, 400 for overs further ahead', async () => {
    const locked = await post(tokens.d, { innings: 1, over: 0, bucket: '6-10' });
    expect(locked.statusCode).toBe(423);
    expect(locked.json()).toMatchObject({ code: 'prediction_locked' });
    expect((await post(tokens.d, { innings: 1, over: 2, bucket: '6-10' })).statusCode).toBe(400);
    // the next over is open
    expect((await post(tokens.d, { innings: 1, over: 1, bucket: '6-10' })).statusCode).toBe(201);
  });

  it('423 even if the in-memory phase lags behind the ball table', async () => {
    const real = engine.openOver.bind(engine);
    engine.openOver = () => ({ cycle: 0, innings: 1, over: 0 }); // stale: pretend over 0 is still open
    const r = await post(tokens.d, { innings: 1, over: 0, bucket: '0-5' });
    engine.openOver = real;
    expect(r.statusCode).toBe(423);
  });

  it('scores a finished over once: 10 exact / 3 adjacent / 0, and is idempotent', async () => {
    let last = (await engine.skip(1))[0];
    while (last.over < 1) last = (await engine.skip(1))[0];
    const { rows } = await db.query<{ runs: number }>(
      "SELECT SUM(runs_bat + extras)::int AS runs FROM balls WHERE match_id='demo' AND cycle=0 AND innings=1 AND over=0",
    );
    const actual = rows[0].runs;
    const { rows: preds } = await db.query<{ bucket: Bucket; points: number }>(
      "SELECT bucket, points FROM predictions WHERE over=0 ORDER BY bucket",
    );
    expect(preds).toHaveLength(3);
    for (const p of preds) expect(p.points).toBe(predictionPoints(p.bucket, actual));
    expect(preds.filter((p) => p.points === 10)).toHaveLength(1);

    const sum = async () => Number((await db.query("SELECT SUM(points) AS s FROM predictions")).rows[0].s);
    const before = await sum();
    expect(await scoreFinished(db, bus, 'demo', 0)).toEqual([]); // nothing left to score
    expect(await sum()).toBe(before);
    // over 1 (user d's prediction) is still being bowled: untouched
    const d = await db.query("SELECT points FROM predictions WHERE over=1");
    expect(d.rows[0].points).toBeNull();
  });

  it('broadcasts prediction_scored and a leaderboard', () => {
    expect(published.filter((m) => m.type === 'prediction_scored')).toHaveLength(3);
    const lb = published.filter((m) => m.type === 'leaderboard').at(-1) as unknown as { top: { rank: number; points: number }[] };
    expect(lb.top.length).toBe(3);
    expect(lb.top[0].rank).toBe(1);
    expect(lb.top[0].points).toBeGreaterThanOrEqual(lb.top[1].points);
  });

  it('GET leaderboard ranks users and returns the caller row', async () => {
    const res = (await get('/api/matches/demo/leaderboard', tokens.a)).json();
    expect(res.total).toBe(3);
    expect(res.top[0].rank).toBe(1);
    expect(res.me).toMatchObject({ name: 'Fan A' });
    const anon = (await get('/api/matches/demo/leaderboard')).json();
    expect(anon.me).toBeNull();
    const mine = (await get('/api/matches/demo/predictions/me', tokens.a)).json();
    expect(mine.predictions[0].actual).not.toBeNull();
    expect(mine.totals.scored).toBe(1);
    expect(mine.totals).toMatchObject({ total: 1, accuracy: expect.any(Number) });
    const limited = (await get('/api/matches/demo/predictions/me?limit=1', tokens.a)).json();
    expect(limited.predictions).toHaveLength(1);
  });
});

describe('rankRows', () => {
  it('uses competition ranking on points then exact hits', () => {
    const row = (name: string, points: number, exact: number) => ({ userId: name, name, points, scored: 5, exact, adjacent: 0 });
    const r = rankRows([row('a', 30, 3), row('b', 30, 3), row('c', 30, 2), row('d', 9, 0)]);
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3, 4]);
    expect(r[0].accuracy).toBe(60);
  });
});
