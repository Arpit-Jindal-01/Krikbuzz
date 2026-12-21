import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { seedAdmin, seedStatic } from '../seed/index.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let close: () => Promise<void>;
const config = loadConfig({
  JWT_SECRET: 'test-secret', ADMIN_EMAIL: 'Admin@Example.com', ADMIN_PASSWORD: 'admin-pass-123',
});

beforeAll(async () => {
  const t = await createTestDb();
  close = t.close;
  await seedStatic(t.db);
  await seedAdmin(t.db, config);
  app = await buildApp({ db: t.db, config, webDist: '/nonexistent' });
  app.get('/__admin', { preHandler: app.requireAdmin }, async () => ({ ok: true }));
});
afterAll(async () => {
  await app.close();
  await close();
});

const post = (url: string, payload: unknown, token?: string) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers: token ? { authorization: `Bearer ${token}` } : {} });
const get = (url: string, token?: string) =>
  app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('signup', () => {
  it('creates a fan and returns token + user', async () => {
    const res = await post('/api/auth/signup', { email: 'Fan1@Example.com', password: 'password123', name: ' Fan One ' });
    expect(res.statusCode).toBe(201);
    const j = res.json();
    expect(j.token).toBeTypeOf('string');
    expect(j.user).toMatchObject({ email: 'fan1@example.com', name: 'Fan One', role: 'fan' });
    expect(j.user.password_hash).toBeUndefined();
    expect(j.user.passwordHash).toBeUndefined();
  });

  it('ignores a client-supplied role (cannot self-promote)', async () => {
    const res = await post('/api/auth/signup', { email: 'sneaky@example.com', password: 'password123', name: 'S', role: 'admin' });
    expect(res.statusCode).toBe(201);
    expect(res.json().user.role).toBe('fan');
  });

  it('rejects duplicates with 409', async () => {
    await post('/api/auth/signup', { email: 'dup@example.com', password: 'password123', name: 'D' });
    const res = await post('/api/auth/signup', { email: 'DUP@example.com', password: 'password123', name: 'D' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'email_taken' });
  });

  it.each([
    [{ email: 'nope', password: 'password123', name: 'X' }],
    [{ email: 'a@b.co', password: 'short', name: 'X' }],
    [{ email: 'a@b.co', password: 'password123', name: '   ' }],
    [{}],
  ])('validates input %j', async (body) => {
    const res = await post('/api/auth/signup', body);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'validation_error' });
    expect(res.json().error).toBeTypeOf('string');
  });
});

describe('login', () => {
  it('logs in with correct credentials', async () => {
    await post('/api/auth/signup', { email: 'login@example.com', password: 'password123', name: 'L' });
    const res = await post('/api/auth/login', { email: 'LOGIN@example.com', password: 'password123' });
    expect(res.statusCode).toBe(200);
    expect(res.json().token).toBeTypeOf('string');
    expect(res.json().user.email).toBe('login@example.com');
  });

  it('rejects wrong password and unknown user identically', async () => {
    const a = await post('/api/auth/login', { email: 'login@example.com', password: 'wrongwrong' });
    const b = await post('/api/auth/login', { email: 'ghost@example.com', password: 'wrongwrong' });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
  });

  it('seeded admin can log in with role admin', async () => {
    const res = await post('/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.role).toBe('admin');
  });
});

describe('bearer auth and roles', () => {
  it('GET /api/me needs a token', async () => {
    expect((await get('/api/me')).statusCode).toBe(401);
    expect((await get('/api/me', 'garbage')).statusCode).toBe(401);
  });

  it('GET /api/me returns the user; PATCH updates the name', async () => {
    const { token } = (await post('/api/auth/signup', { email: 'me@example.com', password: 'password123', name: 'Me' })).json();
    expect((await get('/api/me', token)).json().user.email).toBe('me@example.com');
    const p = await app.inject({ method: 'PATCH', url: '/api/me', payload: { name: 'Renamed' }, headers: { authorization: `Bearer ${token}` } });
    expect(p.statusCode).toBe(200);
    expect(p.json().user.name).toBe('Renamed');
  });

  it('admin-only route: 401 anonymous, 403 fan, 200 admin', async () => {
    const fan = (await post('/api/auth/signup', { email: 'f2@example.com', password: 'password123', name: 'F' })).json().token;
    const admin = (await post('/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123' })).json().token;
    expect((await get('/__admin')).statusCode).toBe(401);
    const forbidden = await get('/__admin', fan);
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toMatchObject({ code: 'forbidden' });
    expect((await get('/__admin', admin)).statusCode).toBe(200);
  });

  it('rejects tokens signed with another secret', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { user } = (await post('/api/auth/signup', { email: 'forge@example.com', password: 'password123', name: 'F' })).json();
    const forged = jwt.sign({ sub: user.id }, 'other-secret');
    expect((await get('/api/me', forged)).statusCode).toBe(401);
  });
});
