import { describe, expect, it } from 'vitest';
import { battingTeamOf, resultOf, chipOf, celebrationOf, crease, groupOvers, liveView, recapOf } from './derive';
import type { BallMsg } from './realtime';

let seq = 0;
const ball = (o: Partial<BallMsg> = {}): BallMsg => ({
  type: 'ball', seq: ++seq, matchId: 'demo', cycle: 0, innings: 1, over: 0, ballInOver: 1, legal: true,
  batter: 'A', nonStriker: 'B', bowler: 'X', runsBat: 0, extras: 0, extraType: null, wicket: null,
  score: { runs: 0, wkts: 0, overs: '0.1', rr: 0, legalBalls: 1, extras: 0, complete: false },
  commentary: null, ts: 0, ...o,
});

describe('derive', () => {
  it('chips and celebrations', () => {
    expect(chipOf(ball({ runsBat: 4 }))).toBe(4);
    expect(chipOf(ball({ wicket: { kind: 'bowled', playerOut: 'A' } }))).toBe('W');
    expect(chipOf(ball({ extraType: 'wide', extras: 1, legal: false }))).toBe('Wd');
    expect(celebrationOf(ball({ runsBat: 6 }))).toBe('six');
    expect(celebrationOf(ball({ runsBat: 4 }))).toBe('four');
    expect(celebrationOf(ball({ wicket: { kind: 'caught', playerOut: 'A' }, runsBat: 0 }))).toBe('wicket');
    expect(celebrationOf(ball({ runsBat: 2 }))).toBeNull();
    // a wide is not a boundary celebration
    expect(celebrationOf(ball({ extraType: 'wide', extras: 5, legal: false }))).toBeNull();
  });

  it('strike rotation', () => {
    expect(crease(ball({ runsBat: 1 }))!.striker).toBe('B');
    expect(crease(ball({ runsBat: 2 }))!.striker).toBe('A');
    expect(crease(ball({ runsBat: 4 }))!.striker).toBe('A');
    expect(crease(ball({ runsBat: 1, ballInOver: 6 }))!.striker).toBe('A'); // odd + over end
    expect(crease(ball({ runsBat: 0, ballInOver: 6 }))!.striker).toBe('B'); // over end only
    expect(crease(ball({ extraType: 'wide', extras: 1, legal: false }))!.striker).toBe('A');
    expect(crease(ball({ extraType: 'wide', extras: 2, legal: false }))!.striker).toBe('B'); // wide + 1 run
    expect(crease(ball({ extraType: 'legbye', extras: 1 }))!.striker).toBe('B');
    expect(crease(ball({ wicket: { kind: 'bowled', playerOut: 'A' } }))!.out).toBe('A');
  });

  it('recap counts only the missed balls', () => {
    expect(recapOf([])).toBeNull();
    const r = recapOf([ball({ runsBat: 6 }), ball({ runsBat: 4 }), ball({ wicket: { kind: 'lbw', playerOut: 'A' } }), ball({ extraType: 'wide', extras: 1, legal: false })])!;
    expect(r).toEqual({ balls: 4, runs: 11, wickets: 1, fours: 1, sixes: 1 });
  });

  it('groups overs and builds the live view', () => {
    const balls = [
      ball({ over: 0, ballInOver: 1, runsBat: 1, score: { runs: 1, wkts: 0, overs: '0.1', rr: 6, legalBalls: 1, extras: 0, complete: false } }),
      ball({ over: 0, ballInOver: 2, batter: 'B', nonStriker: 'A', runsBat: 4, score: { runs: 5, wkts: 0, overs: '0.2', rr: 15, legalBalls: 2, extras: 0, complete: false } }),
      ball({ over: 1, ballInOver: 1, bowler: 'Y', batter: 'B', nonStriker: 'A', runsBat: 0, score: { runs: 5, wkts: 0, overs: '1.1', rr: 5, legalBalls: 7, extras: 0, complete: false } }),
    ];
    const g = groupOvers(balls);
    expect(g.map((x) => [x.over, x.runs, x.score])).toEqual([[0, 5, '5/0'], [1, 0, '5/0']]);
    const v = liveView(balls, { maxOvers: 10, maxWickets: 10 })!;
    expect(v.bowler?.name).toBe('Y');
    expect(v.lastOver).toEqual({ over: 0, runs: 5, wickets: 0 });
    expect(v.thisOver).toHaveLength(1);
    expect(v.batters.map((b) => b.name).sort()).toEqual(['A', 'B']);
    expect(v.batters.find((b) => b.onStrike)?.name).toBe('B');
  });

  it('batting team and result text', () => {
    const t = (id: string) => ({ id, name: id + ' XI', short: id, color: '#fff' });
    const meta = { battingFirst: 'B', config: { maxWickets: 10 }, teams: { a: t('A'), b: t('B') } };
    expect(battingTeamOf(meta, 1).id).toBe('B');
    expect(battingTeamOf(meta, 2).id).toBe('A');
    const last = (runs: number, wkts: number) => ({ innings: 2, score: { runs, wkts, overs: '9.4', rr: 0, legalBalls: 0, extras: 0, target: 151, complete: true } });
    expect(resultOf(meta, last(152, 6))).toBe('A XI won by 4 wickets');
    expect(resultOf(meta, last(140, 10))).toBe('B XI won by 10 runs');
    expect(resultOf(meta, last(150, 8))).toBe('Match tied');
    expect(resultOf(meta, { innings: 1, score: last(1, 1).score })).toBeNull();
  });
});
