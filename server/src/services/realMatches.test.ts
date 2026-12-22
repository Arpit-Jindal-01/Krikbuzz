import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { Db } from '../db/index.js';
import { createTestDb } from '../test/helpers.js';
import { normalize, normalizeScorecard, normalizeSchedule, POLL_MS, RealMatchService } from './realMatches.js';

const payload = {
  status: 'success',
  info: { hitsToday: 3, hitsLimit: 100 },
  data: [
    { id: 'a1', name: 'India vs Australia, 2nd T20I', matchType: 't20', status: 'India need 20 runs', venue: 'Chennai', dateTimeGMT: '2026-12-21T09:00:00', teams: ['India', 'Australia'], teamInfo: [{ name: 'India', shortname: 'ind' }, { name: 'Australia', shortname: 'AUS' }], score: [{ r: 160, w: 7, o: 20, inning: 'Australia Inning 1' }, { r: 141, w: 4, o: 17.2, inning: 'India Inning 1' }], matchStarted: true, matchEnded: false },
    { id: 'b2', name: 'Done v Over', matchType: 'odi', status: 'Done won by 5 runs', teams: ['Done', 'Over'], score: [], matchStarted: true, matchEnded: true, dateTimeGMT: '2026-12-20T09:00:00' },
    { id: 'c3', name: 'Not started', teams: ['X', 'Y'], matchStarted: false },
    { id: '', name: 'no id' },
    { name: 'junk', teams: ['only one'], matchStarted: true, id: 'd4' },
  ],
};

describe('normalize', () => {
  it('matches odd score labels from the real provider', () => {
    const [m] = normalize({ data: [{ id: 'x', name: 'JK v HYD', teams: ['Jammu and Kashmir', 'Hyderabad'], matchStarted: true, score: [{ r: 321, w: 10, o: 50, inning: 'jammu and kashmir' }, { r: 275, w: 7, o: 41.5, inning: 'Jammu and Kashmir,Hyderabad' }] }] });
    expect(m.teams.map((t) => t.score?.runs)).toEqual([321, 275]);
  });
  it('keeps started matches, live first, with short codes and clean innings labels', () => {
    const m = normalize(payload);
    expect(m.map((x) => x.id)).toEqual(['a1', 'b2', 'c3']);
    expect(m.find((x) => x.id === 'c3')?.upcoming).toBe(true);
    expect(m.find((x) => x.id === 'a1')?.upcoming).toBe(false);
    expect(m[0]).toMatchObject({ live: true, format: 'T20', teams: [{ short: 'IND' }, { short: 'AUS' }] });
    expect(m[0].scores[1]).toEqual({ label: 'India', runs: 141, wickets: 4, overs: 17.2 });
    expect(m[0].teams[0].score).toEqual({ runs: 141, wickets: 4, overs: 17.2 });
    expect(m[0].teams[1].score).toEqual({ runs: 160, wickets: 7, overs: 20 });
    expect(m[1].ended).toBe(true);
  });
  it('survives garbage', () => {
    expect(normalize(null)).toEqual([]);
    expect(normalize({ data: 'x' })).toEqual([]);
    expect(normalize({ data: [null, 5, {}] })).toEqual([]);
  });
});

describe('RealMatchService', () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => ({ db, close } = await createTestDb()));
  afterAll(async () => close());

  it('is disabled without a key, and the endpoint says so', async () => {
    const app = await buildApp({ db });
    const r = await app.inject({ url: '/api/real-matches' });
    expect(r.json()).toEqual({ enabled: false, matches: [], updatedAt: null });
    await app.close();
  });

  it('polls once, serves the stored copy, and does not spend a call while it is fresh', async () => {
    await db.query("DELETE FROM kv WHERE key='real_matches_v3'");
    let calls = 0;
    let t = 1_000_000;
    const f = (async () => { calls++; return new Response(JSON.stringify(payload)); }) as typeof fetch;
    const svc = new RealMatchService(db, 'test-key', f, () => t);
    expect(await svc.refresh()).toBe(true);
    expect(await svc.refresh()).toBe(false); // fresh: skipped
    expect(calls).toBe(1);
    t += POLL_MS;
    expect(await svc.refresh()).toBe(true);
    expect(calls).toBe(2);

    const app = await buildApp({ db, realMatches: svc });
    const r = (await app.inject({ url: '/api/real-matches' })).json();
    expect(r.enabled).toBe(true);
    expect(r.matches).toHaveLength(3);
    await app.close();
  });

  it('keeps the last good copy when the provider fails', async () => {
    let t = 9_000_000;
    const bad = (async () => new Response('nope', { status: 500 })) as typeof fetch;
    const svc = new RealMatchService(db, 'test-key', bad, () => t);
    t += POLL_MS * 2;
    expect(await svc.refresh()).toBe(false);
    expect((await svc.get())?.matches).toHaveLength(3);
    const quota = (async () => new Response(JSON.stringify({ status: 'failure', reason: 'hits limit' }))) as typeof fetch;
    expect(await new RealMatchService(db, 'k', quota, () => t).refresh(true)).toBe(false);
    expect((await svc.get())?.matches).toHaveLength(3);
  });
});

const cardPayload = {
  status: 'success',
  info: { hitsToday: 10, hitsLimit: 100 },
  data: {
    scorecard: [
      {
        inning: 'Australia Inning 1',
        batting: [
          { batsman: { id: '1', name: 'D Warner' }, 'dismissal-text': 'c Rahul b Shami', r: 52, b: 30, '4s': 6, '6s': 2, sr: 173.33 },
          { batsman: { name: 'M Marsh' }, dismissal: 'notout', r: 10, b: 8, '4s': 1, '6s': 0, sr: 125 },
          { r: 5 },
        ],
        bowling: [{ bowler: { name: 'M Shami' }, o: 4, m: 0, r: 30, w: 2, eco: 7.5 }],
      },
      { inning: 'India Inning 1', batting: [], bowling: [] },
    ],
  },
};

describe('normalizeScorecard', () => {
  it('maps batting and bowling, skips empty innings and nameless rows', () => {
    const c = normalizeScorecard(cardPayload);
    expect(c).toHaveLength(1);
    expect(c[0].label).toBe('Australia');
    expect(c[0].batting).toEqual([
      { name: 'D Warner', how: 'c Rahul b Shami', runs: 52, balls: 30, fours: 6, sixes: 2, sr: 173.33 },
      { name: 'M Marsh', how: 'notout', runs: 10, balls: 8, fours: 1, sixes: 0, sr: 125 },
    ]);
    expect(c[0].bowling[0]).toMatchObject({ name: 'M Shami', wickets: 2, eco: 7.5 });
    expect(normalizeScorecard({})).toEqual([]);
  });
});

describe('RealMatchService.scorecard', () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => ({ db, close } = await createTestDb()));
  afterAll(async () => close());

  it('only serves matches in the current list, caches, and stops at the daily budget', async () => {
    await db.query("DELETE FROM kv WHERE key LIKE 'real_%'");
    let cardCalls = 0;
    let hits = 10;
    const t = 5_000_000;
    const f = (async (url: string) => {
      if (String(url).includes('match_scorecard')) {
        cardCalls++;
        return new Response(JSON.stringify({ ...cardPayload, info: { hitsToday: hits, hitsLimit: 100 } }));
      }
      return new Response(JSON.stringify({ ...payload, info: { hitsToday: hits, hitsLimit: 100 } }));
    }) as unknown as typeof fetch;
    const svc = new RealMatchService(db, 'k', f, () => t);
    await svc.refresh(true);
    expect(await svc.scorecard('does-not-exist')).toBeNull();

    const a = await svc.scorecard('a1');
    expect(a?.card.innings[0].batting[0].name).toBe('D Warner');
    await svc.scorecard('a1');
    expect(cardCalls).toBe(1); // second open served from cache

    await db.query("DELETE FROM kv WHERE key='real_sc_a1'");
    hits = 99;
    await svc.refresh(true); // records hitsToday=99
    expect(await svc.scorecard('a1')).toBeNull(); // over budget, nothing cached
    expect(cardCalls).toBe(1);

    // "Scorecard not found" is cached as an empty card, not retried.
    await db.query("DELETE FROM kv WHERE key='real_sc_b2'");
    hits = 20;
    await svc.refresh(true);
    const nf = (async (url: string) => String(url).includes('match_scorecard')
      ? (cardCalls++, new Response(JSON.stringify({ status: 'failure', reason: 'ERR: Scorecard b2 not found', info: { hitsToday: 21, hitsLimit: 100 } })))
      : new Response(JSON.stringify({ ...payload, info: { hitsToday: 20, hitsLimit: 100 } }))) as unknown as typeof fetch;
    const svc2 = new RealMatchService(db, 'k', nf, () => t);
    const before = cardCalls;
    expect((await svc2.scorecard('b2'))?.card.innings).toEqual([]);
    await svc2.scorecard('b2');
    expect(cardCalls - before).toBe(1);

    hits = 99;
    await svc.refresh(true);
    await db.query("DELETE FROM kv WHERE key='real_sc_a1'");
    const app = await buildApp({ db, realMatches: svc });
    expect((await app.inject({ url: '/api/real-matches/a1/scorecard' })).statusCode).toBe(503);
    expect((await app.inject({ url: '/api/real-matches/!!/scorecard' })).statusCode).toBe(404);
    await app.close();
  });
});

describe('schedule', () => {
  const now = Date.parse('2026-12-22T10:00:00Z');
  const fx = (id: string, date: string, started = false) => ({ id, name: `${id} v Z, 1st T20I`, matchType: 't20i', status: 'Match not started', venue: 'Rajkot', dateTimeGMT: date, teams: [id, 'Z'], teamInfo: [{ name: id, shortname: id.slice(0, 3), img: 'https://x/y.png' }, { name: 'Z', shortname: 'ZZZ' }], matchStarted: started, matchEnded: false });
  const body = { status: 'success', data: [fx('late', '2026-12-26T13:30:00'), fx('soon', '2026-12-22T13:30:00'), fx('stale', '2026-12-20T13:30:00'), fx('live', '2026-12-22T08:00:00', true), null] };

  it('keeps only future fixtures, soonest first', () => {
    expect(normalizeSchedule(body, now).map((m) => m.id)).toEqual(['soon', 'late']);
    expect(normalizeSchedule({}, now)).toEqual([]);
  });

  it('serves the stored schedule through the endpoint', async () => {
    const { db, close } = await createTestDb();
    let calls = 0;
    const f = (async (url: string) => { calls++; return new Response(JSON.stringify({ ...body, info: { hitsToday: 5, hitsLimit: 100 } })); }) as unknown as typeof fetch;
    const svc = new RealMatchService(db, 'k', f, () => now);
    expect(await svc.refreshSchedule()).toBe(true);
    expect(await svc.refreshSchedule()).toBe(false);
    expect(calls).toBe(1);
    const app = await buildApp({ db, realMatches: svc });
    const r = (await app.inject({ url: '/api/real-matches/schedule' })).json();
    expect(r.enabled).toBe(true);
    expect(r.matches.map((m: { id: string }) => m.id)).toEqual(['soon', 'late']);
    await app.close();
    await close();
  });
});
