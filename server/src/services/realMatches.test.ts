import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { Db } from '../db/index.js';
import { createTestDb } from '../test/helpers.js';
import { normalize, POLL_MS, RealMatchService } from './realMatches.js';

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
    expect(m.map((x) => x.id)).toEqual(['a1', 'b2']);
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
    await db.query("DELETE FROM kv WHERE key='real_matches_v2'");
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
    expect(r.matches).toHaveLength(2);
    await app.close();
  });

  it('keeps the last good copy when the provider fails', async () => {
    let t = 9_000_000;
    const bad = (async () => new Response('nope', { status: 500 })) as typeof fetch;
    const svc = new RealMatchService(db, 'test-key', bad, () => t);
    t += POLL_MS * 2;
    expect(await svc.refresh()).toBe(false);
    expect((await svc.get())?.matches).toHaveLength(2);
    const quota = (async () => new Response(JSON.stringify({ status: 'failure', reason: 'hits limit' }))) as typeof fetch;
    expect(await new RealMatchService(db, 'k', quota, () => t).refresh(true)).toBe(false);
    expect((await svc.get())?.matches).toHaveLength(2);
  });
});
