import { describe, expect, it } from 'vitest';
import {
  type BallRecord, bucketOf, predictionPoints, scorecard, scoreboard, formatOvers, runsByOver,
} from './cricket';

let seq = 0;
const ball = (o: Partial<BallRecord> = {}): BallRecord => ({
  seq: ++seq, innings: 1, over: 0, ballInOver: 1, legal: true,
  batter: 'A', nonStriker: 'B', bowler: 'X',
  runsBat: 0, extras: 0, extraType: null, wicket: null, ...o,
});
const wide = (n = 1) => ball({ legal: false, extras: n, extraType: 'wide' });
const noball = (bat = 0) => ball({ legal: false, extras: 1, runsBat: bat, extraType: 'noball' });

describe('scoreboard', () => {
  it('is zeroed for no balls', () => {
    const s = scoreboard([]);
    expect(s).toMatchObject({ runs: 0, wkts: 0, overs: '0.0', rr: 0, complete: false });
  });

  it('counts runs, wickets, legal balls and run rate', () => {
    const balls = [
      ball({ runsBat: 4 }), ball({ runsBat: 1 }), ball({ runsBat: 6 }),
      ball({ wicket: { kind: 'bowled', playerOut: 'A' } }), ball(), ball({ runsBat: 2 }),
    ];
    const s = scoreboard(balls);
    expect(s.runs).toBe(13);
    expect(s.wkts).toBe(1);
    expect(s.overs).toBe('1.0');
    expect(s.rr).toBe(13);
  });

  it('wides and no-balls add runs but are not legal balls', () => {
    const s = scoreboard([wide(), noball(4), ball({ runsBat: 1 }), wide(3)]);
    expect(s.runs).toBe(1 + 5 + 1 + 3);
    expect(s.legalBalls).toBe(1);
    expect(s.overs).toBe('0.1');
    expect(s.extras).toBe(5);
  });

  it('byes are legal and not off the bat', () => {
    const s = scoreboard([ball({ extras: 2, extraType: 'bye' })]);
    expect(s.runs).toBe(2);
    expect(s.legalBalls).toBe(1);
  });

  it('formats overs correctly', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(117)).toBe('19.3');
  });

  it('completes on overs, wickets or target', () => {
    const sixty = Array.from({ length: 60 }, () => ball());
    expect(scoreboard(sixty, { maxOvers: 10, maxWickets: 10 }).complete).toBe(true);
    expect(scoreboard(sixty.slice(0, 59), { maxOvers: 10, maxWickets: 10 }).complete).toBe(false);
    const wk = Array.from({ length: 3 }, () => ball({ wicket: { kind: 'bowled', playerOut: 'A' } }));
    expect(scoreboard(wk, { maxOvers: 10, maxWickets: 3 }).complete).toBe(true);
    const chase = [ball({ runsBat: 6 }), ball({ runsBat: 6 })];
    expect(scoreboard(chase, { maxOvers: 10, maxWickets: 10, target: 12 }).complete).toBe(true);
  });

  it('computes target, runs needed, balls left and required rate', () => {
    const s = scoreboard(
      [ball({ runsBat: 4 }), ball({ runsBat: 2 }), wide()],
      { maxOvers: 10, maxWickets: 10, target: 61 },
    );
    expect(s.target).toBe(61);
    expect(s.runsNeeded).toBe(61 - 7);
    expect(s.ballsLeft).toBe(58);
    expect(s.rrr).toBe(5.59);
  });

  it('never reports negative runs needed', () => {
    const s = scoreboard([ball({ runsBat: 6 })], { maxOvers: 10, maxWickets: 10, target: 3 });
    expect(s.runsNeeded).toBe(0);
  });
});

describe('scorecard', () => {
  const innings: BallRecord[] = [
    ball({ runsBat: 4 }),                                              // A 4
    ball({ runsBat: 1, batter: 'A', nonStriker: 'B' }),                // A 5
    ball({ batter: 'B', nonStriker: 'A', runsBat: 6 }),                // B 6
    wide(),                                                            // wide
    ball({ batter: 'B', nonStriker: 'A', wicket: { kind: 'caught', playerOut: 'B', fielder: 'F' } }),
    ball({ batter: 'C', nonStriker: 'A', extras: 1, extraType: 'legbye' }),
    ball({ batter: 'C', nonStriker: 'A', runsBat: 0, wicket: { kind: 'runout', playerOut: 'A', fielder: 'G' } }),
    // over 1, bowler Y: a maiden
    ...Array.from({ length: 6 }, (_, i) => ball({ over: 1, ballInOver: i + 1, bowler: 'Y', batter: 'C', nonStriker: 'D' })),
  ];
  const sc = scorecard(innings);

  it('batting lines', () => {
    const a = sc.batting.find((b) => b.name === 'A')!;
    expect(a).toMatchObject({ runs: 5, fours: 1, sixes: 0, out: true, howOut: 'run out (G)' });
    const b = sc.batting.find((x) => x.name === 'B')!;
    expect(b).toMatchObject({ runs: 6, balls: 2, sixes: 1, out: true, howOut: 'c F b X' });
    expect(b.strikeRate).toBe(300);
  });

  it('wides are not balls faced', () => {
    const a = sc.batting.find((x) => x.name === 'A')!;
    expect(a.balls).toBe(2);
  });

  it('leg byes do not credit the batter', () => {
    const c = sc.batting.find((x) => x.name === 'C')!;
    expect(c.runs).toBe(0);
  });

  it('bowling figures, wickets credit and maidens', () => {
    const x = sc.bowling.find((b) => b.name === 'X')!;
    expect(x.wickets).toBe(1); // run out is not credited
    expect(x.runs).toBe(4 + 1 + 6 + 1); // wide charged; leg bye not
    expect(x.overs).toBe('1.0');
    const y = sc.bowling.find((b) => b.name === 'Y')!;
    expect(y).toMatchObject({ maidens: 1, runs: 0, overs: '1.0', economy: 0, dots: 6 });
  });

  it('extras breakdown', () => {
    expect(sc.extras).toEqual({ wides: 1, noBalls: 0, byes: 0, legByes: 1, total: 2 });
  });

  it('fall of wickets', () => {
    expect(sc.fallOfWickets).toEqual([
      { wicketNo: 1, runs: 12, overs: '0.4', player: 'B' },
      { wicketNo: 2, runs: 13, overs: '1.0', player: 'A' },
    ]);
  });

  it('partnerships split on pair change', () => {
    expect(sc.partnerships[0]).toMatchObject({ batters: ['A', 'B'], runs: 4 + 1 + 6 + 1 + 0, balls: 4 });
    expect(sc.partnerships.length).toBeGreaterThanOrEqual(3);
    expect(sc.currentPartnership?.batters).toEqual(['C', 'D']);
  });

  it('total matches scoreboard', () => {
    expect(sc.total).toEqual(scoreboard(innings));
  });
});

describe('predictions', () => {
  it('buckets', () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });
  it('scores exact 10, adjacent 3, else 0', () => {
    expect(predictionPoints('6-10', 8)).toBe(10);
    expect(predictionPoints('0-5', 8)).toBe(3);
    expect(predictionPoints('11+', 8)).toBe(3);
    expect(predictionPoints('0-5', 14)).toBe(0);
    expect(predictionPoints('11+', 2)).toBe(0);
  });
});

describe('runsByOver', () => {
  it('sums incl. extras', () => {
    const m = runsByOver([ball({ over: 0, runsBat: 2 }), wide(), ball({ over: 1, runsBat: 4 })]);
    expect(m.get(0)).toBe(3);
    expect(m.get(1)).toBe(4);
  });
});
