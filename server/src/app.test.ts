import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('without a database', () => {
  it('health ok', async () => {
    const app = await buildApp({ webDist: '/nonexistent' });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('other API routes return 503 JSON', async () => {
    const app = await buildApp({ webDist: '/nonexistent' });
    const res = await app.inject({ method: 'GET', url: '/api/matches' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ code: 'db_unavailable' });
  });

  it('unknown api route returns JSON 404 shape', async () => {
    const app = await buildApp({ webDist: '/nonexistent' });
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Not found', code: 'not_found' });
  });
});
