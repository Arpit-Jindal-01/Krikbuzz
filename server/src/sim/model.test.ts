import { describe, expect, it } from 'vitest';
import { scoreboard, type BallRecord } from '@krik/shared';
import { MatchSim, mulberry32, type SimBall, type SimSquad } from './model.js';

const mk = (id: string): SimSquad => {
  const names = Array.from({ length: 11 }, (_, i) => `${id}${i + 1}`);
  return {
    teamId: id,
    batters: names,
    keeper: names[3],
    all: names,
    bowlers: [
      { name: names[7], style: 'Right-arm fast' }, { name: names[8], style: 'Off-spin' },
      { name: names[9], style: 'Left-arm fast' }, { name: names[10], style: 'Leg-spin' },
      { name: names[4], style: 'Right-arm medium' }, { name: names[6], style: 'Left-arm orthodox' },
    ],
  };
};
const cfg = { maxOvers: 10, maxWickets: 10 };
const play = (seed: number) => {
  const sim = new MatchSim(mk('A'), mk('B'), mulberry32(seed), cfg);
  const balls: SimBall[] = [];
  for (let b = sim.next(); b; b = sim.next()) balls.push(b);
  return { sim, balls };
};
const rec = (b: SimBall, i: number): BallRecord => ({ ...b, seq: i + 1 });

describe('MatchSim', () => {
  it('is deterministic for a seed', () => {
    expect(play(7).balls).toEqual(play(7).balls);
    expect(play(7).balls).not.toEqual(play(8).balls);
  });

  it('plays two valid innings across many seeds', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { sim, balls } = play(seed);
      expect(sim.done).toBe(true);
      const i1 = balls.filter((b) => b.innings === 1).map(rec);
      const i2 = balls.filter((b) => b.innings === 2).map(rec);
      expect(i1.length + i2.length).toBe(balls.length);
      const s1 = scoreboard(i1, cfg);
      expect(s1.complete).toBe(true);
      expect(s1.legalBalls <= 60 && s1.wkts <= 10).toBe(true);
      const s2 = scoreboard(i2, { ...cfg, target: s1.runs + 1 });
      expect(s2.complete).toBe(true);
      // chase stops the moment the target is reached, never earlier/later
      if (s2.runs >= s1.runs + 1) {
        const before = scoreboard(i2.slice(0, -1), { ...cfg, target: s1.runs + 1 });
        expect(before.runs).toBeLessThan(s1.runs + 1);
      }
    }
  });

  it('keeps every delivery internally consistent', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { balls } = play(seed);
      for (const inn of [1, 2]) {
        const list = balls.filter((b) => b.innings === inn);
        let prevOver = -1;
        const dismissed = new Set<string>();
        let prevBowler = '';
        for (const b of list) {
          expect(b.batter).not.toBe(b.nonStriker);
          expect(dismissed.has(b.batter)).toBe(false);
          expect(dismissed.has(b.nonStriker)).toBe(false);
          if (b.over !== prevOver) {
            expect(b.bowler).not.toBe(prevBowler);
            prevOver = b.over;
          }
          prevBowler = b.bowler;
          expect(b.ballInOver).toBeGreaterThanOrEqual(1);
          expect(b.ballInOver).toBeLessThanOrEqual(6);
          if (!b.legal) {
            expect(['wide', 'noball']).toContain(b.extraType);
            expect(b.extras).toBeGreaterThanOrEqual(1);
            expect(b.wicket).toBeNull();
          }
          if (b.extraType === 'wide') expect(b.runsBat).toBe(0);
          if (b.wicket) {
            expect([b.batter, b.nonStriker]).toContain(b.wicket.playerOut);
            dismissed.add(b.wicket.playerOut);
          }
        }
        // no bowler exceeds 2 overs
        const overs = new Map<string, Set<number>>();
        for (const b of list) overs.set(b.bowler, (overs.get(b.bowler) ?? new Set()).add(b.over));
        for (const s of overs.values()) expect(s.size).toBeLessThanOrEqual(2);
      }
    }
  });

  it('produces all three prediction buckets regularly (game stays interesting)', () => {
    const counts = { low: 0, mid: 0, high: 0 };
    for (let seed = 1; seed <= 80; seed++) {
      const { balls } = play(seed);
      const per = new Map<string, number>();
      for (const b of balls) per.set(`${b.innings}:${b.over}`, (per.get(`${b.innings}:${b.over}`) ?? 0) + b.runsBat + b.extras);
      for (const r of per.values()) r <= 5 ? counts.low++ : r <= 10 ? counts.mid++ : counts.high++;
    }
    const total = counts.low + counts.mid + counts.high;
    for (const v of Object.values(counts)) expect(v / total).toBeGreaterThan(0.18);
  });

  it('forces a wicket on the next ball', () => {
    const sim = new MatchSim(mk('A'), mk('B'), mulberry32(3), cfg);
    sim.forceWicketNext = true;
    const b = sim.next()!;
    expect(b.wicket).not.toBeNull();
    expect(b.legal).toBe(true);
  });

  it('reports the upcoming over', () => {
    const sim = new MatchSim(mk('A'), mk('B'), mulberry32(5), cfg);
    expect(sim.upcoming()).toEqual({ innings: 1, over: 0, nextCycle: false });
    sim.next();
    expect(sim.upcoming()).toEqual({ innings: 1, over: 1, nextCycle: false });
  });

  it('opens innings 2 / next cycle from the last over', () => {
    const sim = new MatchSim(mk('A'), mk('B'), mulberry32(11), { maxOvers: 2, maxWickets: 10 });
    // bowl until the last over of innings 1 has started
    while (sim.over < 1) sim.next();
    sim.next();
    expect(sim.upcoming()).toMatchObject({ innings: 2, over: 0 });
  });

  it('ends with a result', () => {
    const { sim } = play(4);
    expect(sim.result()).toBeTypeOf('string');
  });
});
