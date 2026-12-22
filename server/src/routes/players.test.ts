import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { seedStatic } from '../seed/index.js';
import { createTestDb } from '../test/helpers.js';
import type { PlayerPhotoService } from '../services/playerPhotos.js';

let app: FastifyInstance;
let close: () => Promise<void>;
const photo = { url: 'https://upload.wikimedia.org/a.jpg', credit: 'X', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:a.jpg', wikidata: 'Q1' };
const stub = { get: async (n: string) => (n === 'Pat Cummins' ? photo : null), prewarm: async () => undefined } as unknown as PlayerPhotoService;

beforeAll(async () => {
  const x = await createTestDb();
  close = x.close;
  await seedStatic(x.db);
  app = await buildApp({ db: x.db, config: loadConfig({ JWT_SECRET: 's' }), playerPhotos: stub, webDist: '/nonexistent' });
});
afterAll(async () => { await app.close(); await close(); });

describe('player photos API', () => {
  it('returns one record per name, null when unverified', async () => {
    const r = (await app.inject({ method: 'GET', url: '/api/players/photos?names=' + encodeURIComponent('Pat Cummins|Nobody Here') })).json();
    expect(r.photos['Pat Cummins']).toMatchObject({ wikidata: 'Q1', license: 'CC BY 4.0' });
    expect(r.photos['Nobody Here']).toBeNull();
  });
  it('rejects bad input', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/players/photos?names=' + encodeURIComponent('a; DROP') })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/players/photos' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/players/photo?name=' })).statusCode).toBe(400);
  });
  it('seeded demo squads use real player names', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/matches/demo' });
    const names = JSON.stringify(r.json());
    expect(names).toContain('Virat Kohli');
    expect(names).not.toContain('Kohlie');
  });
});

describe('player search and profile', () => {
  it('searches by any words in name or team', async () => {
    const r = (await app.inject({ method: 'GET', url: '/api/players/search?q=kohli' })).json().players;
    expect(r[0]).toMatchObject({ name: 'Virat Kohli', team: { short: 'IND' } });
    expect((await app.inject({ method: 'GET', url: '/api/players/search?q=' + encodeURIComponent('virat k') })).json().players[0].name).toBe('Virat Kohli');
    const byTeam = (await app.inject({ method: 'GET', url: '/api/players/search?q=' + encodeURIComponent('australia cummins') })).json().players;
    expect(byTeam.map((p: { name: string }) => p.name)).toEqual(['Pat Cummins']);
    expect((await app.inject({ method: 'GET', url: '/api/players/search?q=k' })).json().players).toEqual([]);
    expect((await app.inject({ method: 'GET', url: '/api/players/search?q=' + encodeURIComponent('%%') })).json().players).toEqual([]);
  });
  it('returns a profile with stats and 404s for unknown ids', async () => {
    const id = (await app.inject({ method: 'GET', url: '/api/players/search?q=kohli' })).json().players[0].id;
    const p = (await app.inject({ method: 'GET', url: `/api/players/${id}` })).json();
    expect(p).toMatchObject({ name: 'Virat Kohli', batting: { innings: expect.any(Number) }, bowling: { innings: expect.any(Number) } });
    expect((await app.inject({ method: 'GET', url: '/api/players/999999' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/players/abc' })).statusCode).toBe(400);
  });
});
