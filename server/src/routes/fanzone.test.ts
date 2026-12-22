import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AiClient, TokenBucket } from '../ai/client.js';
import { fakeProvider } from '../ai/fake.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { MemoryBus, matchChannel } from '../realtime/bus.js';
import { seedStatic } from '../seed/index.js';
import { SlidingWindow } from '../services/limiter.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let close: () => Promise<void>;
const bus = new MemoryBus();
const seen: { type: string; [k: string]: unknown }[] = [];
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const ai = new AiClient([{ provider: fakeProvider(() => '{"allowed":true}'), bucket: new TokenBucket(1000, 1000) }]);
const auth = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });
const post = (who: string, text: string, replyTo?: number) =>
  app.inject({ method: 'POST', url: '/api/matches/demo/chat', payload: { text, replyTo } as object, headers: auth(who) });

beforeAll(async () => {
  const x = await createTestDb();
  close = x.close;
  await seedStatic(x.db);
  bus.subscribe(matchChannel('demo'), (raw) => seen.push(JSON.parse(raw)));
  app = await buildApp({ db: x.db, config: loadConfig({ JWT_SECRET: 's' }), ai, bus, chatLimiter: new SlidingWindow(50, 10_000), webDist: '/nonexistent' });
  for (const n of ['a', 'b']) {
    const r = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `${n}@f.test`, password: 'password123', name: `Fan ${n}` } })).json();
    tokens[n] = r.token;
    ids[n] = r.user.id;
  }
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('Fan Zone', () => {
  it('lets a fan pick, change and clear a supporter team, and rejects unknown teams', async () => {
    const put = (teamId: string | null, who = 'a') => app.inject({ method: 'PUT', url: '/api/me/team', payload: { teamId } as object, headers: auth(who) });
    expect((await put('mum')).json()).toEqual({ favTeam: 'mum' });
    expect((await put('nope')).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/me/team', payload: { teamId: 'mum' } as object })).statusCode).toBe(401);
    const m = (await post('a', 'What a six by India')).json().message;
    expect(m.team).toMatchObject({ id: 'mum', short: 'IND' });
    expect((await put('che')).json()).toEqual({ favTeam: 'che' });
    expect((await put(null)).json()).toEqual({ favTeam: null });
  });

  it('threads replies under their root and counts them', async () => {
    const root = (await post('a', 'Brilliant over from the bowler')).json().message;
    const r1 = (await post('b', 'Agreed, that was the turning point', root.id)).json().message;
    expect(r1.replyTo).toBe(root.id);
    // replying to a reply attaches to the root
    const r2 = (await post('a', 'Totally', r1.id)).json().message;
    expect(r2.replyTo).toBe(root.id);
    expect((await post('a', 'ghost', 999999)).statusCode).toBe(400);
    const feed = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat' })).json().messages;
    expect(feed.every((x: { replyTo: number | null }) => x.replyTo === null)).toBe(true);
    expect(feed.find((x: { id: number }) => x.id === root.id).replies).toBe(2);
    const th = (await app.inject({ method: 'GET', url: `/api/matches/demo/chat/${root.id}/replies` })).json().messages;
    expect(th.map((x: { id: number }) => x.id)).toEqual([r1.id, r2.id]);
    expect(seen.some((e) => e.type === 'chat' && e.replyTo === root.id)).toBe(true);
  });

  it('toggles reactions per user, shows my own, and broadcasts counts', async () => {
    const m = (await post('a', 'Unreal catch')).json().message;
    const url = `/api/matches/demo/chat/${m.id}/reactions`;
    const on = (await app.inject({ method: 'POST', url, payload: { kind: 'like' } as object, headers: auth('b') })).json();
    expect(on).toMatchObject({ on: true, mine: ['like'], reactions: { like: 1, fire: 0, wow: 0 } });
    await app.inject({ method: 'POST', url, payload: { kind: 'like' } as object, headers: auth('a') });
    const feed = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat', headers: auth('b') })).json().messages;
    expect(feed.find((x: { id: number }) => x.id === m.id)).toMatchObject({ reactions: { like: 2 }, mine: ['like'] });
    const off = (await app.inject({ method: 'POST', url, payload: { kind: 'like' } as object, headers: auth('b') })).json();
    expect(off).toMatchObject({ on: false, mine: [], reactions: { like: 1 } });
    expect(seen.filter((e) => e.type === 'chat_reaction').length).toBeGreaterThanOrEqual(3);
    expect((await app.inject({ method: 'POST', url, payload: { kind: 'bad' } as object, headers: auth('b') })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/matches/demo/chat/999999/reactions', payload: { kind: 'like' } as object, headers: auth('b') })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url, payload: { kind: 'like' } as object })).statusCode).toBe(401);
  });

  it('filters by topic, counts match the filter, and unknown topics are rejected', async () => {
    await post('b', 'Wicket! Bowled him cleanly');
    const fz = (await app.inject({ method: 'GET', url: '/api/matches/demo/fanzone' })).json();
    const wicket = fz.topics.find((t: { id: string }) => t.id === 'wicket');
    const six = fz.topics.find((t: { id: string }) => t.id === 'six');
    expect(wicket.count).toBeGreaterThanOrEqual(1);
    expect(six.count).toBeGreaterThanOrEqual(1);
    expect(fz.topics.map((t: { label: string }) => t.label)).toEqual(expect.arrayContaining(['#India', '#Australia', '#Six']));
    const f = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat?topic=wicket' })).json().messages;
    expect(f.length).toBeGreaterThanOrEqual(1);
    expect(f.every((x: { text: string }) => /wicket|bowled/i.test(x.text))).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/api/matches/demo/chat?topic=zzz' })).statusCode).toBe(400);
  });

  it('ranks top fans, lists active fans, supporter counts and a public profile', async () => {
    await app.inject({ method: 'PUT', url: '/api/me/team', payload: { teamId: 'mum' } as object, headers: auth('b') });
    const fz = (await app.inject({ method: 'GET', url: '/api/matches/demo/fanzone', headers: auth('b') })).json();
    expect(fz.me).toEqual({ favTeam: 'mum' });
    expect(fz.topFans[0].rank).toBe(1);
    expect(fz.topFans[0].points).toBeGreaterThanOrEqual(fz.topFans[1].points);
    expect(fz.active.length).toBe(2);
    expect(fz.active.every((a: { online: boolean }) => a.online)).toBe(true);
    expect(fz.supporters.find((s: { id: string }) => s.id === 'mum')).toMatchObject({ fans: 1 });
    expect((await app.inject({ method: 'GET', url: '/api/matches/demo/fanzone' })).json().me).toBeNull();
    const p = (await app.inject({ method: 'GET', url: `/api/users/${ids.b}/public` })).json();
    expect(p).toMatchObject({ name: 'Fan b', team: { short: 'IND' } });
    expect(p.community.messages).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(p)).not.toContain('@');
    expect((await app.inject({ method: 'GET', url: '/api/users/not-a-uuid/public' })).statusCode).toBe(404);
  });
});
