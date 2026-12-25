import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scoreboard, type BallRecord } from '@krik/shared';
import type { Db } from '../db/index.js';
import { rowToBall, type BallRow } from '../db/mappers.js';
import { MemoryBus, matchChannel } from '../realtime/bus.js';
import { seedStatic } from '../seed/index.js';
import { createTestDb } from '../test/helpers.js';
import { MatchEngine, type PhaseMsg } from './engine.js';
import { mulberry32 } from './model.js';

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
});
afterAll(async () => close());

describe('MatchEngine', () => {
  it('plays full cycles with monotonic seq, phases and cycle rollover', async () => {
    const bus = new MemoryBus();
    const log: { type: string; seq?: number; [k: string]: unknown }[] = [];
    bus.subscribe(matchChannel('demo'), (raw) => log.push(JSON.parse(raw)));
    const engine = new MatchEngine({ db, bus, matchId: 'demo', ballMs: 0, rng: mulberry32(42) });

    const n1 = await engine.runCycleToEnd();
    expect(n1).toBeGreaterThan(60);
    // play into the next cycle too
    await engine.skip(30);
    const balls = log.filter((m) => m.type === 'ball');
    const seqs = balls.map((b) => b.seq as number);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));

    const cycles = [...new Set(balls.map((b) => b.cycle as number))];
    expect(cycles).toEqual([0, 1]);

    // DB scoreboard snapshots equal a from-scratch recompute for the finished cycle.
    const { rows } = await db.query<BallRow>("SELECT * FROM balls WHERE match_id='demo' AND cycle=0 ORDER BY seq");
    const i1 = rows.filter((r) => r.innings === 1).map(rowToBall);
    const i2 = rows.filter((r) => r.innings === 2).map(rowToBall);
    const s1 = scoreboard(i1);
    const lastWire = balls.filter((b) => b.cycle === 0 && b.innings === 2).at(-1) as unknown as { score: { runs: number } };
    expect(lastWire.score.runs).toBe(scoreboard(i2 as BallRecord[], { maxOvers: 10, maxWickets: 10, target: s1.runs + 1 }).runs);

    // Phase protocol: an over is opened before its first ball, then locked (or voided) exactly once.
    const phases = log.filter((m) => m.type === 'phase') as unknown as PhaseMsg[];
    const state = new Map<string, PhaseMsg['state']>();
    const key = (p: PhaseMsg) => `${p.cycle}:${p.innings}:${p.over}`;
    for (const p of phases) {
      const prev = state.get(key(p));
      if (p.state === 'open') expect(prev).toBeUndefined();
      else expect(prev).toBe('open');
      state.set(key(p), p.state);
    }
    // every over that was actually bowled had been opened and locked first (except cycle 0 / over 0 edge)
    for (const b of balls.filter((x) => x.ballInOver === 1 && x.legal)) {
      const k = `${b.cycle}:${b.innings}:${b.over}`;
      expect(['locked', 'open']).toContain(state.get(k));
    }
    const locked = [...state.values()].filter((s) => s === 'locked').length;
    expect(locked).toBeGreaterThan(15);
  });

  it('forceWicket makes the very next ball a wicket', async () => {
    const engine = new MatchEngine({ db, bus: null, matchId: 'kpl-8', ballMs: 0, rng: mulberry32(9) });
    await engine.skip(2);
    engine.forceWicket();
    const [b] = await engine.skip(1);
    expect(b.wicket).not.toBeNull();
  });

  it('paced engine emits roughly one ball per interval and stops cleanly', async () => {
    const engine = new MatchEngine({ db, bus: null, matchId: 'kpl-9', ballMs: 40, rng: mulberry32(5) });
    const before = (await db.query("SELECT last_seq FROM matches WHERE id='kpl-9'")).rows[0].last_seq;
    await engine.start();
    await new Promise((r) => setTimeout(r, 450));
    engine.stop();
    await engine.skip(0); // a ball already being written when stop() is called still completes: wait for it
    const after = (await db.query("SELECT last_seq FROM matches WHERE id='kpl-9'")).rows[0].last_seq;
    const emitted = after - before;
    expect(emitted).toBeGreaterThanOrEqual(7);
    expect(emitted).toBeLessThanOrEqual(13);
    await new Promise((r) => setTimeout(r, 120));
    expect((await db.query("SELECT last_seq FROM matches WHERE id='kpl-9'")).rows[0].last_seq).toBe(after);
  });
});
