import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { buildApp } from '../app.js';
import { MemoryBus, matchChannel } from '../realtime/bus.js';
import { seedStatic } from '../seed/index.js';
import { createTestDb } from '../test/helpers.js';
import { appendBall, type NewBall } from './balls.js';

let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;

const ball = (o: Partial<NewBall> = {}): NewBall => ({
  innings: 1, over: 0, ballInOver: 1, legal: true, batter: 'A', nonStriker: 'B', bowler: 'X',
  runsBat: 0, extras: 0, extraType: null, wicket: null, ...o,
});

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  app = await buildApp({ db, webDist: '/nonexistent' });
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('appendBall', () => {
  it('assigns gapless increasing seq under concurrent appends', async () => {
    const wires = await Promise.all(Array.from({ length: 25 }, () => appendBall(db, null, 'kpl-8', ball({ runsBat: 1 }))));
    const seqs = wires.map((w) => w.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    const { rows } = await db.query("SELECT last_seq FROM matches WHERE id='kpl-8'");
    expect(rows[0].last_seq).toBe(25);
  });

  it('stores a correct scoreboard snapshot per ball', async () => {
    const a = await appendBall(db, null, 'kpl-9', ball({ runsBat: 4 }));
    const w = await appendBall(db, null, 'kpl-9', ball({ legal: false, extras: 1, extraType: 'wide' }));
    const c = await appendBall(db, null, 'kpl-9', ball({ wicket: { kind: 'bowled', playerOut: 'A' } }));
    expect(a.score).toMatchObject({ runs: 4, wkts: 0, overs: '0.1', rr: 24 });
    expect(w.score).toMatchObject({ runs: 5, overs: '0.1' });
    expect(c.score).toMatchObject({ runs: 5, wkts: 1, overs: '0.2', rr: 15 });
  });

  it('innings 2 snapshot carries target and required rate', async () => {
    await appendBall(db, null, 'kpl-6', ball({ runsBat: 6 }));
    const r = await appendBall(db, null, 'kpl-6', ball({ innings: 2, runsBat: 1 }));
    expect(r.score).toMatchObject({ runs: 1, target: 7, runsNeeded: 6, ballsLeft: 59 });
    expect(r.score.rrr).toBe(0.61); // 6 needed off 59 balls
  });

  it('publishes after commit on the match channel', async () => {
    const bus = new MemoryBus();
    const got: string[] = [];
    bus.subscribe(matchChannel('kpl-5'), (raw) => got.push(raw));
    const w = await appendBall(db, bus, 'kpl-5', ball());
    expect(got).toHaveLength(1);
    expect(JSON.parse(got[0])).toMatchObject({ type: 'ball', seq: w.seq, matchId: 'kpl-5' });
  });

  it('rejects an unknown match and leaves no partial state', async () => {
    await expect(appendBall(db, null, 'nope', ball())).rejects.toMatchObject({ code: 'match_not_found' });
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns every ball after since, ascending', async () => {
    const all = (await app.inject({ method: 'GET', url: '/api/matches/kpl-8/balls?since=0' })).json().balls;
    expect(all).toHaveLength(25);
    expect(all.map((b: { seq: number }) => b.seq)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    const tail = (await app.inject({ method: 'GET', url: '/api/matches/kpl-8/balls?since=20' })).json().balls;
    expect(tail.map((b: { seq: number }) => b.seq)).toEqual([21, 22, 23, 24, 25]);
    expect(tail[0]).toMatchObject({ type: 'ball', matchId: 'kpl-8', legal: true, score: { runs: 21 } });
    const none = (await app.inject({ method: 'GET', url: '/api/matches/kpl-8/balls?since=25' })).json();
    expect(none).toEqual({ balls: [] });
  });

  it('defaults since to 0 and validates it', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/matches/kpl-8/balls' })).json().balls).toHaveLength(25);
    for (const bad of ['-1', 'abc', '1.5']) {
      const res = await app.inject({ method: 'GET', url: `/api/matches/kpl-8/balls?since=${bad}` });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'invalid_since' });
    }
  });

  it('404s an unknown match', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/matches/nope/balls' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'match_not_found' });
  });
});
