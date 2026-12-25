import { describe, expect, it } from 'vitest';
import { AiClient, TokenBucket } from './client.js';
import type { BallFacts } from './commentary.js';
import { fakeProvider } from './fake.js';
import { ABOUT, acceptLine, fill, rejectReason, kindOf, KINDS, LineBank } from './lineBank.js';

const ball = (o: Partial<BallFacts> = {}): BallFacts => ({
  seq: 5, over: 3, ballInOver: 2, legal: true, batter: 'Virat Kohli', nonStriker: 'Rohit Sharma', bowler: 'Pat Cummins',
  runsBat: 0, extras: 0, extraType: null, wicket: null, score: { runs: 40, wkts: 1 }, ...o,
});
const FOUR = { en: '{bowler} to {batter}, FOUR! What a strike.', hi: '{bowler} की गेंद, {batter} का शानदार चौका!', hinglish: '{bowler} to {batter}, FOUR! Kya baat hai.' };
const ONE = { en: '{bowler} to {batter}, {runs}, easily taken.', hi: '{bowler} की गेंद, {batter} ने आराम से {runs} लिए।', hinglish: '{bowler} to {batter}, {runs}, aaram se.' };

describe('line bank', () => {
  it('sorts balls into kinds, and leaves mixed ones to the template', () => {
    expect(kindOf(ball())).toBe('dot');
    expect(kindOf(ball({ runsBat: 6 }))).toBe('six');
    expect(kindOf(ball({ extras: 1, extraType: 'wide' }))).toBe('wide');
    expect(kindOf(ball({ wicket: { kind: 'lbw', playerOut: 'Virat Kohli' } }))).toBe('lbw');
    expect(kindOf(ball({ runsBat: 1, wicket: { kind: 'runout', playerOut: 'Rohit Sharma' } }))).toBeNull();
    expect(kindOf(ball({ runsBat: 4, extras: 1, extraType: 'noball' }))).toBeNull();
  });

  it('accepts grounded lines', () => {
    expect(acceptLine('four', FOUR)).toEqual(FOUR);
    expect(acceptLine('one', ONE)).toEqual(ONE);
  });

  it('rejects invented details, wrong events, digits, names and missing placeholders', () => {
    const bad = (k: (typeof KINDS)[number], base: typeof FOUR, en: string) => expect(acceptLine(k, { ...base, en })).toBeNull();
    bad('four', FOUR, '{bowler} to {batter}, FOUR through the covers!');
    bad('four', FOUR, '{bowler} to {batter}, SIX!');
    bad('dot', ABOUT.dot.example, '{bowler} to {batter}, no run, solid length.');
    bad('caught', ABOUT.caught.example, '{bowler} to {batter}, OUT, caught low!');
    bad('four', FOUR, '{bowler} to {batter}, FOUR! Now on 50.');
    bad('four', FOUR, '{bowler} to {batter}, FOUR! Just like Tendulkar.');
    bad('four', FOUR, '{bowler} is hit for FOUR!');
    bad('four', FOUR, '{batter} meets {bowler}, FOUR!');
    bad('one', ONE, '{bowler} to {batter}, a couple taken.');
    bad('one', ONE, '{bowler} to {batter}, OUT! {runs}.');
    expect(acceptLine('four', null)).toBeNull();
  });

  it('every example given to the model passes our own rules', () => {
    for (const k of KINDS) expect([k, rejectReason(k, ABOUT[k].example)]).toEqual([k, null]);
  });

  it('refuses clumsy run wording and says why', () => {
    expect(rejectReason('wide', { ...ABOUT.wide.example, en: '{bowler} to {batter}, wide, {runs} extra runs' })).toBe('en: run repeated');
    expect(rejectReason('bye', { ...ABOUT.bye.example, en: '{bowler} to {batter}, {runs} byes, cleanly taken.' })).toBe('en: word order');
    expect(rejectReason('four', { ...FOUR, en: '{bowler} to {batter}, FOUR! {runs}.' })).toBe('en: {runs} not allowed');
  });

  it('fills from the ball only: the player who is out, correct singular and plural', () => {
    expect(fill(ONE, ball({ runsBat: 1 }))!.en).toBe('Pat Cummins to Virat Kohli, 1 run, easily taken.');
    expect(fill(ONE, ball({ runsBat: 2 }))!.en).toBe('Pat Cummins to Virat Kohli, 2 runs, easily taken.');
    const t = { en: '{batter} OUT, caught by {fielder} off {bowler}.', hi: 'x', hinglish: 'x' };
    expect(fill(t, ball({ wicket: { kind: 'caught', playerOut: 'Rohit Sharma', fielder: 'Travis Head' } }))!.en).toBe('Rohit Sharma OUT, caught by Travis Head off Pat Cummins.');
    expect(fill(t, ball({ wicket: { kind: 'caught', playerOut: 'Rohit Sharma' } }))).toBeNull();
  });

  it('one request serves many balls, is saved, and survives a restart', async () => {
    let saved: unknown;
    const db = { query: async (_q: string, p: unknown[]) => { if (p.length === 2) saved = JSON.parse(p[1] as string); return { rows: p.length === 1 && saved ? [{ value: saved }] : [] }; } } as never;
    const p = fakeProvider(() => JSON.stringify({ lines: [FOUR] }));
    const ai = new AiClient([{ provider: p, bucket: new TokenBucket(100, 0) }]);
    const bank = new LineBank();
    for (let i = 0; i < KINDS.length; i++) await bank.grow(db, ai); // only the FOUR request yields a usable line
    expect(bank.covered()).toBe(1);
    const calls = p.calls.length;
    for (let seq = 1; seq < 500; seq++) expect(bank.lineFor(ball({ seq, runsBat: 4 }))!.en).toBe('Pat Cummins to Virat Kohli, FOUR! What a strike.');
    expect(p.calls.length).toBe(calls);
    const again = new LineBank();
    await again.load(db);
    expect(again.lineFor(ball({ runsBat: 4 }))).not.toBeNull();
    expect(again.lineFor(ball())).toBeNull();
  });
});
