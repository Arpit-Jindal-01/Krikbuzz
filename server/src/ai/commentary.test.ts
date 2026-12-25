import { describe, expect, it } from 'vitest';
import { AiClient, TokenBucket } from './client.js';
import { templateCommentary, upgradeCommentary, validateCommentary, validateLine, worthUpgrading, type BallFacts } from './commentary.js';
import { fakeProvider } from './fake.js';
import { makeUpgrader } from '../services/commentaryUpgrade.js';
import { MemoryBus } from '../realtime/bus.js';
import type { WireBall } from '../services/balls.js';

const ball = (o: Partial<BallFacts> = {}): BallFacts => ({
  seq: 7, over: 2, ballInOver: 3, legal: true, batter: 'Dhruv Iyer', nonStriker: 'Karthik Subramani', bowler: 'Vihaan Joshi',
  runsBat: 4, extras: 0, extraType: null, wicket: null, score: { runs: 43, wkts: 1 }, ...o,
});

const ai = (reply: () => string) => new AiClient([{ provider: fakeProvider(reply), bucket: new TokenBucket(30, 0) }]);

describe('template commentary', () => {
  it('produces three non-empty lines for every kind of ball, and each passes the validator', () => {
    const cases: Partial<BallFacts>[] = [
      { runsBat: 0 }, { runsBat: 1 }, { runsBat: 2 }, { runsBat: 3 }, { runsBat: 4 }, { runsBat: 6 },
      { runsBat: 0, extras: 1, extraType: 'wide', legal: false },
      { runsBat: 2, extras: 1, extraType: 'noball', legal: false },
      { runsBat: 0, extras: 2, extraType: 'bye' }, { runsBat: 0, extras: 1, extraType: 'legbye' },
      { runsBat: 0, wicket: { kind: 'bowled', playerOut: 'Dhruv Iyer' } },
      { runsBat: 1, wicket: { kind: 'caught', playerOut: 'Dhruv Iyer', fielder: 'Aman Rao' } },
      { runsBat: 0, wicket: { kind: 'runout', playerOut: 'Karthik Subramani', fielder: 'Aman Rao' } },
    ];
    for (const seq of [1, 2, 3, 4, 5, 6]) {
      for (const c of cases) {
        const b = ball({ seq, ...c });
        const t = templateCommentary(b);
        expect(t.en && t.hi && t.hinglish).toBeTruthy();
        // The deterministic fallback must satisfy the same grounding rules as AI output.
        expect(validateCommentary(t, b), JSON.stringify([c, t])).not.toBeNull();
      }
    }
  });
});

describe('validator (no invented facts)', () => {
  const b = ball();
  it('accepts a grounded line', () => {
    expect(validateLine('Vihaan Joshi to Dhruv Iyer, FOUR! Cracked through cover.', b, { latin: true })).not.toBeNull();
  });
  it('rejects a number that is not in the ball', () => {
    expect(validateLine('Dhruv Iyer smashes FOUR and reaches 50!', b, { latin: true })).toBeNull();
    expect(validateLine('That makes it 99 for the over', b, { latin: true })).toBeNull();
  });
  it('allows the real score and over', () => {
    expect(validateLine('Dhruv Iyer, FOUR! Score 43/1 after 3.3.', ball({ over: 2 }), { latin: true })).not.toBeNull();
    expect(validateLine('Dhruv Iyer, FOUR! Score 43/1 after 9.3.', ball({ over: 2 }), { latin: true })).toBeNull();
    expect(validateLine('Dhruv Iyer, FOUR! Now 43/1.', b, { latin: true })).not.toBeNull();
  });
  it('rejects a player who is not in the ball', () => {
    expect(validateLine('Vihaan Joshi to Dhruv Iyer, FOUR! Just like Virat Kohli.', b, { latin: true })).toBeNull();
  });
  it('rejects claiming a wicket, six or four that did not happen', () => {
    expect(validateLine('Dhruv Iyer is OUT!', b, { latin: true })).toBeNull();
    expect(validateLine('SIX! Huge hit by Dhruv Iyer.', b, { latin: true })).toBeNull();
    expect(validateLine('Dhruv Iyer defends, FOUR!', ball({ runsBat: 1 }), { latin: true })).toBeNull();
  });
  it('rejects a line that hides a wicket', () => {
    expect(validateLine('Good ball from Vihaan Joshi.', ball({ runsBat: 0, wicket: { kind: 'bowled', playerOut: 'Dhruv Iyer' } }), { latin: true })).toBeNull();
  });
  it('rejects empty and very long output', () => {
    expect(validateLine('', b, { latin: true })).toBeNull();
    expect(validateLine('x'.repeat(300), b, { latin: true })).toBeNull();
    expect(validateLine(42, b, { latin: true })).toBeNull();
  });
  it('needs all three languages', () => {
    expect(validateCommentary({ en: 'Dhruv Iyer, FOUR!', hi: 'चौका!' }, b)).toBeNull();
    expect(validateCommentary({ en: 'Dhruv Iyer, FOUR!', hi: 'ध्रुव का चौका!', hinglish: 'Dhruv Iyer ka FOUR!' }, b)).not.toBeNull();
  });
});

describe('upgradeCommentary', () => {
  const good = JSON.stringify({ en: 'Vihaan Joshi to Dhruv Iyer, FOUR! Crisp drive.', hi: 'ध्रुव अय्यर का शानदार चौका!', hinglish: 'Dhruv Iyer ka FOUR, kya shot!' });
  it('returns validated lines', async () => {
    expect(await upgradeCommentary(ai(() => good), ball())).toMatchObject({ en: expect.stringContaining('FOUR') });
  });
  it('rejects an invented number and keeps the template (returns null)', async () => {
    const bad = JSON.stringify({ en: 'Dhruv Iyer, FOUR! His 50th boundary.', hi: 'चौका!', hinglish: 'FOUR!' });
    expect(await upgradeCommentary(ai(() => bad), ball())).toBeNull();
  });
  it('returns null for non-JSON, provider errors and disabled AI', async () => {
    expect(await upgradeCommentary(ai(() => 'not json'), ball())).toBeNull();
    expect(await upgradeCommentary(ai(() => { throw new Error('x'); }), ball())).toBeNull();
    expect(await upgradeCommentary(new AiClient([]), ball())).toBeNull();
  });
  it('sends only the ball facts to the model', async () => {
    const p = fakeProvider(() => good);
    await upgradeCommentary(new AiClient([{ provider: p, bucket: new TokenBucket(30, 0) }]), ball());
    const sent = JSON.parse(p.calls[0].user);
    expect(Object.keys(sent).sort()).toEqual(['batter', 'bowler', 'extraType', 'extras', 'over', 'runsOffBat', 'scoreAfterBall', 'wicket'].sort());
  });
});

describe('budget and upgrader', () => {
  it('spends one-off rewrites on wickets only', () => {
    expect(worthUpgrading(ball({ runsBat: 6, seq: 1 }))).toBe(false);
    expect(worthUpgrading(ball({ runsBat: 0, seq: 1, wicket: { kind: 'bowled', playerOut: 'x' } }))).toBe(true);
    expect(worthUpgrading(ball({ runsBat: 1, seq: 1 }))).toBe(false);
    expect(worthUpgrading(ball({ runsBat: 1, seq: 3 }))).toBe(false);
  });

  const wire = (): WireBall => ({
    type: 'ball', seq: 9, matchId: 'demo', cycle: 1, innings: 1, over: 2, ballInOver: 3, legal: true, batter: 'Dhruv Iyer',
    nonStriker: 'Karthik Subramani', bowler: 'Vihaan Joshi', runsBat: 0, extras: 0, extraType: null, wicket: { kind: 'bowled', playerOut: 'Dhruv Iyer' },
    score: { runs: 43, wkts: 1 } as never, commentary: null, ts: 0,
  });

  it('does not call the model when nobody is watching, and never blocks', async () => {
    const p = fakeProvider(() => '{}');
    const client = new AiClient([{ provider: p, bucket: new TokenBucket(30, 0) }]);
    const queries: unknown[] = [];
    const up = makeUpgrader({ db: { query: async (...a: unknown[]) => queries.push(a) } as never, bus: new MemoryBus(), ai: client, viewers: () => 0 });
    up(wire());
    await new Promise((r) => setTimeout(r, 20));
    expect(p.calls.length).toBe(0);
    expect(queries.length).toBe(0);
  });

  it('with viewers: updates the row and publishes a commentary message', async () => {
    const good = JSON.stringify({ en: 'Vihaan Joshi to Dhruv Iyer, OUT! Bowled.', hi: 'ध्रुव अय्यर बोल्ड!', hinglish: 'Dhruv Iyer OUT, bowled!' });
    const client = ai(() => good);
    const queries: unknown[][] = [];
    const bus = new MemoryBus();
    const got: string[] = [];
    bus.subscribe('match:demo', (raw) => got.push(raw));
    const up = makeUpgrader({ db: { query: async (...a: unknown[]) => queries.push(a) } as never, bus, ai: client, viewers: () => 3 });
    up(wire());
    await new Promise((r) => setTimeout(r, 30));
    expect(queries.length).toBe(1);
    expect(JSON.parse(got[0])).toMatchObject({ type: 'commentary', seq: 9, source: 'ai' });
  });
});
