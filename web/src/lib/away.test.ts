import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLive } from '../store/live';
import { useMatch } from '../store/match';
import { useNav } from '../store/ui';
import { forgetSeen, missedSince, scoreVisible, startAwayTracker } from './away';
import type { BallMsg } from './realtime';

const ball = (seq: number, o: Partial<BallMsg> = {}): BallMsg => ({
  type: 'ball', seq, matchId: 'demo', cycle: 0, innings: 1, over: 0, ballInOver: 1, legal: true,
  batter: 'A', nonStriker: 'B', bowler: 'X', runsBat: 1, extras: 0, extraType: null, wicket: null,
  score: { runs: seq, wkts: 0, overs: '0.1', rr: 6, legalBalls: 1, extras: 0, complete: false },
  commentary: null, ts: 0, ...o,
});
const range = (a: number, b: number, o: Partial<BallMsg> = {}) => Array.from({ length: b - a + 1 }, (_, i) => ball(a + i, o));

const disk = new Map<string, string>();
const doc = Object.assign(new EventTarget(), { hidden: false });
const setHidden = (h: boolean) => { doc.hidden = h; doc.dispatchEvent(new Event('visibilitychange')); };
const bowl = (a: number, b: number) => { for (const x of range(a, b)) useMatch.getState().ingest(x); };
let stop: (() => void) | undefined;
const open = () => { stop = startAwayTracker(); vi.advanceTimersByTime(1000); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) });
  disk.clear(); forgetSeen(); doc.hidden = false;
  useNav.getState().reset();
  useNav.setState({ liveSub: 'live' });
  useLive.setState({ status: 'online', synced: true });
  useMatch.setState({ matchId: 'demo', meta: null, balls: range(1, 5), cycle: 0, loading: false, staleSince: null, recap: null });
});
afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('while you were away', () => {
  it('knows which screens show the score', () => {
    const at = (tab: 'home' | 'live' | 'predict' | 'fans', sub: string[] = [], liveSub = 'live') =>
      scoreVisible({ tab, liveSub, stacks: { home: [], live: [], predict: [], fans: [], ask: [], [tab]: sub } as never });
    expect([at('home'), at('live'), at('predict'), at('fans'), at('live', [], 'scorecard')]).toEqual([true, true, true, true, true]);
    expect([at('home', ['search']), at('live', ['schedule']), at('live', [], 'squads'), at('fans', ['profile'])]).toEqual([false, false, false, false]);
  });

  it('says nothing on a first visit or while watching', () => {
    open();
    bowl(6, 12);
    expect(useMatch.getState().recap).toBeNull();
  });

  it('recaps balls bowled while on a screen without the score', () => {
    open();
    useNav.getState().push('search');
    bowl(6, 9);
    expect(useMatch.getState().recap).toBeNull();
    useNav.getState().pop();
    vi.advanceTimersByTime(1000);
    expect(useMatch.getState().recap).toMatchObject({ balls: 4, runs: 4 });
  });

  it('recaps after the app was in the background', () => {
    open();
    setHidden(true);
    bowl(6, 8);
    setHidden(false);
    bowl(9, 10); // queued while suspended, delivered just after resuming
    vi.advanceTimersByTime(1000);
    expect(useMatch.getState().recap).toMatchObject({ balls: 5 });
  });

  it('recaps after the app was closed and reopened', () => {
    open();
    stop?.(); forgetSeen();
    useMatch.setState({ balls: range(1, 25), recap: null });
    open();
    expect(useMatch.getState().recap).toMatchObject({ balls: 20 });
  });

  it('says a new match started instead of counting across matches', () => {
    open();
    stop?.(); forgetSeen();
    useMatch.setState({ balls: range(300, 310, { cycle: 2 }), cycle: 2 });
    open();
    expect(useMatch.getState().recap).toMatchObject({ newMatch: true, balls: 11 });
  });

  it('waits until the connection has caught up', () => {
    open();
    useLive.getState().setStatus('reconnecting');
    useLive.getState().setStatus('online');
    bowl(6, 9);
    vi.advanceTimersByTime(1000);
    expect(useMatch.getState().recap).toBeNull();
    useLive.getState().setSynced(true);
    vi.advanceTimersByTime(1000);
    expect(useMatch.getState().recap).toMatchObject({ balls: 4 });
  });

  it('ignores a server that restarted its count', () => {
    expect(missedSince({ seq: 900, cycle: 4 }, range(1, 5)).missed).toEqual([]);
  });
});
