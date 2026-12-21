import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AiClient, TokenBucket } from '../ai/client.js';
import { fakeProvider } from '../ai/fake.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { Db } from '../db/index.js';
import { seedStatic } from '../seed/index.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';
import { createTestDb } from '../test/helpers.js';
import { loadMatchData } from './ask.js';
import { computeHighlights, generateSummary, loadSummaries } from './summary.js';

let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let engine: MatchEngine;
const none = new AiClient([]);
const withAi = (reply: (user: string) => string) =>
  new AiClient([{ provider: fakeProvider((r) => reply(r.user)), bucket: new TokenBucket(1000, 1000) }]);

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  engine = new MatchEngine({ db, bus: null, matchId: 'demo', ballMs: 0, rng: mulberry32(5) });
  await engine.skip(75); // the first innings (10 overs) is complete and the second has started
  app = await buildApp({ db, config: loadConfig({ JWT_SECRET: 's' }), engines: new Map([['demo', engine]]), webDist: '/nonexistent' });
});
afterAll(async () => {
  engine.stop();
  await app.close();
  await close();
});

const innings1 = async () => {
  const d = (await loadMatchData(db, 'demo'))!;
  return { d, balls: d.balls.filter((b) => b.innings === 1) };
};

describe('innings summary', () => {
  it('computes three highlights deterministically, with receipts that are real ball seqs', async () => {
    const { d, balls } = await innings1();
    const r = computeHighlights(balls, 'Team X', d.cfg);
    expect(r.highlights.map((h) => h.kind)).toEqual(['batting', 'bowling', 'turning_point']);
    const seqs = new Set(balls.map((b) => b.seq));
    for (const h of r.highlights) {
      expect(h.receipts.length).toBeGreaterThan(0);
      expect(h.receipts.every((s) => seqs.has(s))).toBe(true);
    }
    expect(r.headline).toMatch(/Team X finished on \d+\/\d+ in 10\.0 overs|Team X finished on \d+\/\d+ in \d+\.\d overs/);
    expect(computeHighlights(balls, 'Team X', d.cfg)).toEqual(r); // same input, same output
  });

  it('stores once, exposes it over REST, and is idempotent', async () => {
    const { cycle } = (await loadMatchData(db, 'demo'))! as unknown as { cycle: number };
    const m = await db.query<{ cycle: number }>('SELECT cycle FROM matches WHERE id=$1', ['demo']);
    const s = await generateSummary(db, none, null, 'demo', m.rows[0].cycle, 1);
    expect(s?.highlights).toHaveLength(3);
    expect(s?.highlights.every((h) => h.source === 'template')).toBe(true);
    expect(await generateSummary(db, none, null, 'demo', m.rows[0].cycle, 1)).toBeNull();
    const res = await app.inject({ url: '/api/matches/demo/summary' });
    expect(res.statusCode).toBe(200);
    expect(res.json().summaries).toHaveLength(1);
    expect((await loadSummaries(db, 'demo'))[0].headline).toBe(s!.headline);
    expect((await app.inject({ url: '/api/matches/nope/summary' })).statusCode).toBe(404);
    void cycle;
  });

  it('keeps AI wording only when every number and name is in the facts', async () => {
    const { d, balls } = await innings1();
    const base = computeHighlights(balls, 'Team X', d.cfg).highlights;
    const known = [...new Set(balls.flatMap((b) => [b.batter, b.nonStriker, b.bowler]))];
    const { phraseHighlights } = await import('./summary.js');
    // Faithful rewording of 0, an invented number for 1, an invented player for 2
    const ai = withAi(() => JSON.stringify({ lines: {
      h0: `${base[0].facts.batter} was brilliant, hitting ${base[0].facts.runs} from ${base[0].facts.balls}.`,
      h1: `${base[1].facts.bowler} took 9 wickets.`,
      h2: `Over ${base[2].facts.over} changed everything thanks to Virat Kohli.`,
    } }));
    const out = await phraseHighlights(ai, base, known);
    expect(out[0]).toContain('brilliant');
    expect(out[1]).toBeNull();
    expect(out[2]).toBeNull();
    // Junk reply: all templates
    expect(await phraseHighlights(withAi(() => 'not json'), base, known)).toEqual([null, null, null]);
    expect(await phraseHighlights(none, base, known)).toEqual([null, null, null]);
  });
});
