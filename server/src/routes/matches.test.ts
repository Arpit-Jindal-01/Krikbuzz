import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { seedStatic } from '../seed/index.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let close: () => Promise<void>;

beforeAll(async () => {
  const t = await createTestDb();
  close = t.close;
  await seedStatic(t.db);
  await seedStatic(t.db); // idempotent
  app = await buildApp({ db: t.db, webDist: '/nonexistent' });
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('matches', () => {
  it('lists seeded matches with live first', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/matches' });
    expect(res.statusCode).toBe(200);
    const { matches } = res.json();
    expect(matches.length).toBe(5);
    expect(matches[0]).toMatchObject({ id: 'demo', status: 'live' });
    expect(matches[0].teams.a.short).toBe('IND');
    expect(matches.filter((m: { status: string }) => m.status === 'upcoming')).toHaveLength(2);
  });

  it('returns a match with 11-player squads', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/matches/demo' });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.match.id).toBe('demo');
    expect(j.squads.mum).toHaveLength(11);
    expect(j.squads.che).toHaveLength(11);
    expect(j.squads.mum.filter((p: { role: string }) => p.role === 'wk')).toHaveLength(1);
  });

  it('404s an unknown match with the error shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/matches/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Match not found', code: 'match_not_found' });
  });
});
