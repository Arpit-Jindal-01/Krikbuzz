import { beforeEach, describe, expect, it } from 'vitest';
import type { BallMsg } from '../lib/realtime';
import { useFx } from './fx';
import { useMatch } from './match';

let seq = 0;
const ball = (o: Partial<BallMsg> = {}): BallMsg => ({
  type: 'ball', seq: ++seq, matchId: 'demo', cycle: 0, innings: 1, over: 0, ballInOver: 1, legal: true,
  batter: 'A', nonStriker: 'B', bowler: 'X', runsBat: 1, extras: 0, extraType: null, wicket: null,
  score: { runs: 1, wkts: 0, overs: '0.1', rr: 6, legalBalls: 1, extras: 0, complete: false },
  commentary: null, ts: 0, ...o,
});

beforeEach(() => {
  seq = 0;
  useMatch.setState({ matchId: 'demo', meta: null, balls: [], cycle: 0, commentary: {}, recap: null });
  useFx.setState({ current: null, queue: [] });
});

describe('match store', () => {
  it('keeps balls ascending and drops duplicates / out-of-order', () => {
    const [b1, b2, b3] = [ball(), ball(), ball()];
    const s = useMatch.getState();
    expect(s.ingest(b1)).toBe(true);
    expect(s.ingest(b3)).toBe(true);
    expect(s.ingest(b2)).toBe(false); // older than the newest
    expect(s.ingest(b3)).toBe(false); // duplicate
    expect(useMatch.getState().balls.map((b) => b.seq)).toEqual([1, 3]);
  });

  it('ignores other matches and stale cycles; a new cycle restarts the scoreboard but not seq', () => {
    const s = useMatch.getState();
    s.ingest(ball({ cycle: 1 }));
    expect(s.ingest(ball({ matchId: 'other', cycle: 1 }))).toBe(false);
    expect(s.ingest(ball({ cycle: 0 }))).toBe(false);
    const c2 = ball({ cycle: 2, seq: 50 });
    expect(s.ingest(c2)).toBe(true);
    expect(useMatch.getState().balls.map((b) => b.seq)).toEqual([50]);
    expect(useMatch.getState().cycle).toBe(2);
  });

  it('stores commentary and updates it in place', () => {
    const s = useMatch.getState();
    s.ingest(ball({ commentary: { en: 'first', source: 'template' } }));
    s.setCommentary(1, { en: 'upgraded', hi: 'हिं', source: 'ai' });
    expect(useMatch.getState().commentary[1]).toMatchObject({ en: 'upgraded', hi: 'हिं', source: 'ai' });
  });

  it('ignores trivial gaps (one or two plain balls) but keeps wickets and sixes', () => {
    useMatch.getState().setRecap([ball({ runsBat: 1 })]);
    expect(useMatch.getState().recap).toBeNull();
    useMatch.getState().setRecap([ball({ runsBat: 1 }), ball({ runsBat: 0 }), ball({ runsBat: 2 })]);
    expect(useMatch.getState().recap).toMatchObject({ balls: 3 });
    useMatch.getState().setRecap([ball({ runsBat: 6 })]);
    expect(useMatch.getState().recap).toMatchObject({ sixes: 1 });
    useMatch.getState().dismissRecap();
  });

  it('recap covers only the replayed balls', () => {
    useMatch.getState().setRecap([ball({ runsBat: 6 }), ball({ runsBat: 0, wicket: { kind: 'bowled', playerOut: 'A' } })]);
    expect(useMatch.getState().recap).toEqual({ balls: 2, runs: 6, wickets: 1, fours: 0, sixes: 1 });
    useMatch.getState().dismissRecap();
    expect(useMatch.getState().recap).toBeNull();
  });
});

describe('fx queue', () => {
  it('plays one at a time and keeps at most 2 waiting', () => {
    const fx = useFx.getState();
    for (const k of ['six', 'four', 'wicket', 'six', 'four'] as const) fx.enqueue(k);
    const s = useFx.getState();
    expect(s.current?.kind).toBe('six');
    expect(s.queue.map((q) => q.kind)).toEqual(['four', 'wicket']);
    s.next();
    expect(useFx.getState().current?.kind).toBe('four');
    useFx.getState().next();
    useFx.getState().next();
    expect(useFx.getState().current).toBeNull();
  });
});
