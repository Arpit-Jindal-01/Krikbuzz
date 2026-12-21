import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { seedAdmin, seedStatic } from '../seed/index.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let close: () => Promise<void>;
let engine: MatchEngine;
let adminToken: string;
let fanToken: string;
const config = loadConfig({ JWT_SECRET: 's', ADMIN_EMAIL: 'admin@x.test', ADMIN_PASSWORD: 'admin-pass-1' });

const sim = (payload: unknown, token?: string, id = 'demo') =>
  app.inject({
    method: 'POST', url: `/api/matches/${id}/simulate`, payload: payload as object,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

beforeAll(async () => {
  const t = await createTestDb();
  close = t.close;
  await seedStatic(t.db);
  await seedAdmin(t.db, config);
  engine = new MatchEngine({ db: t.db, bus: null, matchId: 'demo', ballMs: 1000, rng: mulberry32(1) });
  app = await buildApp({ db: t.db, config, engines: new Map([['demo', engine]]), webDist: '/nonexistent' });
  adminToken = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'admin@x.test', password: 'admin-pass-1' } })).json().token;
  fanToken = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: 'f@x.test', password: 'password123', name: 'F' } })).json().token;
});
afterAll(async () => {
  engine.stop();
  await app.close();
  await close();
});

describe('POST /api/matches/:id/simulate', () => {
  it('is admin only: 401 without token, 403 for a fan', async () => {
    expect((await sim({ balls: 1 })).statusCode).toBe(401);
    const res = await sim({ balls: 1 }, fanToken);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'forbidden' });
  });

  it('admin can step the match by n balls', async () => {
    const res = await sim({ balls: 3 }, adminToken);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, emitted: 3 });
    const balls = (await app.inject({ method: 'GET', url: '/api/matches/demo/balls' })).json().balls;
    expect(balls).toHaveLength(3);
  });

  it('admin can start, pause and reset', async () => {
    expect((await sim({ action: 'start' }, adminToken)).json().engine.status).toBe('running');
    expect((await sim({ action: 'pause' }, adminToken)).json().engine.status).toBe('paused');
    const before = engine.info().cycle;
    const r = await sim({ action: 'reset' }, adminToken);
    expect(r.json().engine.cycle).toBe(before + 1);
  });

  it('can force a wicket', async () => {
    expect((await sim({ force: 'wicket' }, adminToken)).statusCode).toBe(200);
    const b = (await sim({ balls: 1 }, adminToken)).statusCode;
    expect(b).toBe(200);
    const balls = (await app.inject({ method: 'GET', url: '/api/matches/demo/balls?since=3' })).json().balls;
    expect(balls.at(-1).wicket).not.toBeNull();
  });

  it('validates the body and the match', async () => {
    for (const bad of [{}, { balls: 0 }, { balls: 101 }, { action: 'explode' }, { force: 'six' }]) {
      const res = await sim(bad, adminToken);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'validation_error' });
    }
    const none = await sim({ balls: 1 }, adminToken, 'kpl-8');
    expect(none.statusCode).toBe(404);
    expect(none.json()).toMatchObject({ code: 'no_simulator' });
  });
});
