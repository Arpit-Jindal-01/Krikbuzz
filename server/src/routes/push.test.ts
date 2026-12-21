import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { webpush } from '../services/webpushLib.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { Db } from '../db/index.js';
import { seedStatic } from '../seed/index.js';
import type { WireBall } from '../services/balls.js';
import { PushService, type PushSub } from '../services/push.js';
import { createTestDb } from '../test/helpers.js';

let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let off: FastifyInstance;
let token = '';
let userId = '';
const sent: { endpoint: string; payload: string }[] = [];
let failWith: Record<string, number> = {};
const vapid = { ...webpush.generateVAPIDKeys(), subject: 'mailto:test@krikbuzz.test' };
const sender = async (sub: PushSub, payload: string) => {
  if (failWith[sub.endpoint]) throw Object.assign(new Error('gone'), { statusCode: failWith[sub.endpoint] });
  sent.push({ endpoint: sub.endpoint, payload });
};
let push: PushService;

const sub = (n: number) => ({ endpoint: `https://push.example.test/send/${n}`, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });
const post = (url: string, payload: unknown, tk: string | null = token) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers: tk ? { authorization: `Bearer ${tk}` } : {} });
const wicketBall = (seq: number, matchId = 'demo'): WireBall => ({
  type: 'ball', seq, matchId, cycle: 0, innings: 1, over: 3, ballInOver: 2, legal: true, batter: 'A', nonStriker: 'B', bowler: 'C',
  runsBat: 0, extras: 0, extraType: null, wicket: { kind: 'bowled', playerOut: 'A' },
  score: { runs: 31, wkts: 2, legalBalls: 20, overs: '3.2', rr: 9.3, extras: 0, complete: false }, commentary: null, ts: 0,
}) as unknown as WireBall;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  push = new PushService(db, vapid, sender);
  app = await buildApp({ db, push, config: loadConfig({ JWT_SECRET: 's', VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey }), webDist: '/nonexistent' });
  off = await buildApp({ db, config: loadConfig({ JWT_SECRET: 's' }), webDist: '/nonexistent' });
  const r = (await post('/api/auth/signup', { email: 'p@a.test', password: 'password123', name: 'P' }, null)).json();
  token = r.token;
  userId = r.user.id;
});
afterAll(async () => {
  await app.close();
  await off.close();
  await close();
});

describe('web push', () => {
  it('exposes the public key, and reports disabled when VAPID is not configured', async () => {
    expect((await app.inject({ url: '/api/push/key' })).json()).toEqual({ enabled: true, publicKey: vapid.publicKey });
    expect((await off.inject({ url: '/api/push/key' })).json()).toEqual({ enabled: false, publicKey: null });
    const r = await off.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: 'o@a.test', password: 'password123', name: 'O' } });
    const res = await off.inject({ method: 'POST', url: '/api/push/subscribe', payload: sub(1), headers: { authorization: `Bearer ${r.json().token}` } });
    expect(res.statusCode).toBe(503);
  });

  it('validates and authenticates subscriptions', async () => {
    expect((await post('/api/push/subscribe', sub(1), null)).statusCode).toBe(401);
    expect((await post('/api/push/subscribe', { endpoint: 'http://insecure.test/x', keys: sub(1).keys })).statusCode).toBe(400);
    expect((await post('/api/push/subscribe', { endpoint: sub(1).endpoint })).statusCode).toBe(400);
    expect((await post('/api/push/subscribe', sub(1))).statusCode).toBe(201);
    expect((await post('/api/push/subscribe', sub(1))).statusCode).toBe(201); // idempotent
    expect(await push.has(userId, sub(1).endpoint)).toBe(true);
    expect((await db.query('SELECT 1 FROM push_subscriptions')).rowCount).toBe(1);
  });

  it('sends one push per subscription on a wicket, never on other balls, and throttles bursts', async () => {
    await post('/api/push/subscribe', sub(2));
    sent.length = 0;
    const quiet = { ...wicketBall(1), wicket: null } as WireBall;
    expect(await push.notifyWicket(quiet, 1_000_000)).toBe(0);
    expect(await push.notifyWicket(wicketBall(2), 1_000_000)).toBe(2);
    expect(sent).toHaveLength(2);
    expect(JSON.parse(sent[0].payload)).toMatchObject({ title: 'WICKET!', body: 'A is out. 31/2 after 3.2 overs.' });
    expect(await push.notifyWicket(wicketBall(3), 1_005_000)).toBe(0); // inside the 15s gap
    expect(await push.notifyWicket(wicketBall(4), 1_020_000)).toBe(2);
  });

  it('removes subscriptions the push service reports as gone, and keeps the rest', async () => {
    failWith = { [sub(2).endpoint]: 410 };
    expect(await push.notifyWicket(wicketBall(5), 2_000_000)).toBe(1);
    expect(await push.has(userId, sub(2).endpoint)).toBe(false);
    expect(await push.has(userId, sub(1).endpoint)).toBe(true);
    failWith = { [sub(1).endpoint]: 500 }; // transient error: keep the subscription
    expect(await push.notifyWicket(wicketBall(6), 3_000_000)).toBe(0);
    expect(await push.has(userId, sub(1).endpoint)).toBe(true);
    failWith = {};
  });

  it('keeps only a user\'s newest 5 devices, and unsubscribe removes one', async () => {
    for (let i = 10; i < 17; i++) await post('/api/push/subscribe', sub(i));
    expect((await db.query('SELECT 1 FROM push_subscriptions WHERE user_id=$1', [userId])).rowCount).toBe(5);
    expect(await push.has(userId, sub(16).endpoint)).toBe(true);
    expect(await push.has(userId, sub(10).endpoint)).toBe(false);
    expect((await post('/api/push/unsubscribe', { endpoint: sub(16).endpoint })).statusCode).toBe(200);
    expect(await push.has(userId, sub(16).endpoint)).toBe(false);
  });
});
