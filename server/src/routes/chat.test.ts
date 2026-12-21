import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AiClient, TokenBucket } from '../ai/client.js';
import { fakeProvider } from '../ai/fake.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { Db } from '../db/index.js';
import { MemoryBus, matchChannel } from '../realtime/bus.js';
import { seedStatic } from '../seed/index.js';
import { SlidingWindow } from '../services/limiter.js';
import { localCheck, moderate } from '../services/moderation.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let db: Db;
let close: () => Promise<void>;
const bus = new MemoryBus();
const seen: { type: string; [k: string]: unknown }[] = [];
const tokens: Record<string, string> = {};
let aiReply: () => string = () => '{"allowed":true}';
const provider = fakeProvider(() => aiReply());
const ai = new AiClient([{ provider, bucket: new TokenBucket(1000, 1000) }]);
let t = 0;

const send = (who: string, text: unknown) =>
  app.inject({ method: 'POST', url: '/api/matches/demo/chat', payload: { text } as object, headers: { authorization: `Bearer ${tokens[who]}` } });

beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  close = x.close;
  await seedStatic(db);
  bus.subscribe(matchChannel('demo'), (raw) => seen.push(JSON.parse(raw)));
  app = await buildApp({ db, config: loadConfig({ JWT_SECRET: 's' }), ai, bus, chatLimiter: new SlidingWindow(5, 10_000, () => t), webDist: '/nonexistent' });
  for (const n of ['a', 'b']) {
    tokens[n] = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `${n}@c.test`, password: 'password123', name: `Fan ${n}` } })).json().token;
  }
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('moderation rules', () => {
  it('blocks profanity incl. obfuscation and Hinglish, links and shouting', () => {
    for (const s of ['you are a f.u.c.k.i.n.g clown', 'sh1t team', 'tu chutiya hai', 'BHENCHOD umpire', 'visit www.scam.com', 'THIS IS THE WORST TEAM EVER SERIOUSLY']) {
      expect(localCheck(s).ok, s).toBe(false);
    }
  });
  it('allows banter and does not flag innocent words', () => {
    for (const s of ['What a six! Dhruv is on fire', 'abcd class assassin', 'Kya shot hai bhai', 'Bowling was damn poor', 'Scunthorpe vs Essex']) {
      expect(localCheck(s).ok, s).toBe(true);
    }
  });
  it('LLM can block what rules miss, and AI failure falls back to the rules', async () => {
    expect((await moderate(new AiClient([{ provider: fakeProvider(() => '{"allowed":false}'), bucket: new TokenBucket(9, 0) }]), 'i will find where you live')).ok).toBe(false);
    const down = new AiClient([{ provider: fakeProvider(() => { throw new Error('down'); }), bucket: new TokenBucket(9, 0) }]);
    expect((await moderate(down, 'nice over')).ok).toBe(true);
    expect((await moderate(down, 'you bitch')).ok).toBe(false);
  });
});

describe('chat routes', () => {
  it('requires auth, validates text', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/matches/demo/chat', payload: { text: 'hi' } })).statusCode).toBe(401);
    expect((await send('a', '   ')).statusCode).toBe(400);
    expect((await send('a', 5)).statusCode).toBe(400);
    expect((await send('a', 'x'.repeat(281))).json()).toMatchObject({ code: 'message_too_long' });
    expect((await app.inject({ method: 'POST', url: '/api/matches/nope/chat', payload: { text: 'hi' }, headers: { authorization: `Bearer ${tokens.a}` } })).statusCode).toBe(404);
  });

  it('stores, lists and broadcasts a message', async () => {
    const r = await send('a', '  Great   over!  ');
    expect(r.statusCode).toBe(201);
    expect(r.json().message).toMatchObject({ text: 'Great over!', name: 'Fan a' });
    expect(seen.find((m) => m.type === 'chat')).toMatchObject({ text: 'Great over!', name: 'Fan a', matchId: 'demo' });
    const list = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat' })).json().messages;
    expect(list.at(-1)).toMatchObject({ text: 'Great over!' });
  });

  it('rate limits 5 per 10s per user with 429 + retry-after, other users unaffected, window slides', async () => {
    t = 1_000_000;
    for (let i = 0; i < 4; i++) expect((await send('b', `msg ${i}`)).statusCode).toBe(201); // a's earlier msg is another user
    expect((await send('b', 'msg 4')).statusCode).toBe(201);
    const over = await send('b', 'msg 5');
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({ code: 'rate_limited' });
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    expect((await send('a', 'still fine')).statusCode).toBe(201);
    t += 10_001;
    expect((await send('b', 'back again')).statusCode).toBe(201);
  });

  it('moderated messages are 422, not stored, not broadcast', async () => {
    t += 20_000;
    const before = seen.filter((m) => m.type === 'chat').length;
    const r = await send('a', 'you absolute bastard');
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ code: 'message_blocked' });
    expect(seen.filter((m) => m.type === 'chat').length).toBe(before);
    const all = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat?limit=100' })).json().messages;
    expect(all.some((m: { text: string }) => m.text.includes('bastard'))).toBe(false);
  });

  it('AI verdict blocks (422); AI down still accepts clean text', async () => {
    t += 20_000;
    aiReply = () => '{"allowed":false}';
    expect((await send('a', 'i know where you live')).statusCode).toBe(422);
    t += 20_000;
    aiReply = () => { throw new Error('down'); };
    expect((await send('a', 'i know the bowler')).statusCode).toBe(201);
    aiReply = () => '{"allowed":true}';
  });

  it('pages history with before/limit', async () => {
    const page = (await app.inject({ method: 'GET', url: '/api/matches/demo/chat?limit=2' })).json().messages;
    expect(page).toHaveLength(2);
    const older = (await app.inject({ method: 'GET', url: `/api/matches/demo/chat?limit=2&before=${page[0].id}` })).json().messages;
    expect(older.every((m: { id: number }) => m.id < page[0].id)).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/api/matches/demo/chat?limit=x' })).statusCode).toBe(400);
  });

  it('reactions are aggregated into one broadcast', async () => {
    const hdr = { authorization: `Bearer ${tokens.a}` };
    expect((await app.inject({ method: 'POST', url: '/api/matches/demo/react', payload: { kind: 'nope' }, headers: hdr })).statusCode).toBe(400);
    for (const kind of ['fire', 'fire', 'wow']) expect((await app.inject({ method: 'POST', url: '/api/matches/demo/react', payload: { kind, n: 2 }, headers: hdr })).statusCode).toBe(202);
    app.reactions.flush();
    const r = seen.filter((m) => m.type === 'reactions');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ fire: 4, wow: 2, bolt: 0 });
  });
});
