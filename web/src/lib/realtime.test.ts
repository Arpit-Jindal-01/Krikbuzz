import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveClient, type BallMsg, type LiveEvent } from './realtime';

class FakeWS {
  static instances: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWS.instances.push(this);
  }
  open() { this.readyState = 1; }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.(); }
  push(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}
const ball = (seq: number) => ({ type: 'ball', seq, matchId: 'demo', ts: 0, score: { runs: seq } });
const hello = (lastSeq: number) => ({ type: 'hello', matchId: 'demo', lastSeq });

let events: LiveEvent[];
let client: LiveClient;
const ws = () => FakeWS.instances[FakeWS.instances.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  FakeWS.instances = [];
  events = [];
  client = new LiveClient({
    matchId: 'demo', WS: FakeWS as unknown as typeof WebSocket, baseUrl: () => 'ws://x',
    random: () => 0, browserEvents: false,
  });
  client.on((e) => events.push(e));
});
afterEach(() => {
  client.stop();
  vi.useRealTimers();
});

const balls = () => events.filter((e) => e.type === 'ball') as Extract<LiveEvent, { type: 'ball' }>[];
const synced = () => events.filter((e) => e.type === 'synced') as Extract<LiveEvent, { type: 'synced' }>[];

describe('LiveClient', () => {
  it('first connect has no since; hello sets the resume point', () => {
    client.start();
    expect(ws().url).toBe('ws://x/ws?matchId=demo');
    ws().open();
    ws().push(hello(40));
    expect(client.lastSeq).toBe(40);
    expect(client.status).toBe('online');
    expect(synced()[0]).toMatchObject({ missed: [], resumed: false });
  });

  it('delivers each ball once, in order, dropping duplicates', () => {
    client.start();
    ws().push(hello(0));
    for (const s of [1, 2, 2, 3, 1, 4]) ws().push(ball(s));
    expect(balls().map((b) => b.ball.seq)).toEqual([1, 2, 3, 4]);
    expect(balls().every((b) => !b.replay)).toBe(true);
  });

  it('reconnects with since=lastSeq and reports the missed balls as a replay', () => {
    client.start();
    ws().push(hello(0));
    ws().push(ball(1));
    ws().push(ball(2));
    ws().close(); // network drop
    expect(client.status).toBe('reconnecting');
    vi.advanceTimersByTime(500);
    expect(ws().url).toBe('ws://x/ws?matchId=demo&since=2');
    events.length = 0;
    ws().open();
    ws().push(hello(6)); // server is at 6: balls 3..6 were missed
    expect(client.status).toBe('online');
    for (const s of [3, 4, 5, 6]) ws().push(ball(s));
    ws().push(ball(7)); // live after replay
    expect(balls().map((b) => [b.ball.seq, b.replay])).toEqual([
      [3, true], [4, true], [5, true], [6, true], [7, false],
    ]);
    const s = synced();
    expect(s).toHaveLength(1);
    expect(s[0].resumed).toBe(true);
    expect(s[0].missed.map((b: BallMsg) => b.seq)).toEqual([3, 4, 5, 6]);
  });

  it('reports synced with nothing missed when the server has no newer balls', () => {
    client.start();
    ws().push(hello(5));
    ws().close();
    vi.advanceTimersByTime(500);
    events.length = 0;
    ws().push(hello(5));
    expect(synced()).toEqual([{ type: 'synced', missed: [], resumed: true }]);
  });

  it('backs off exponentially (capped) and resets after a good connection', () => {
    client.start();
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      const before = FakeWS.instances.length;
      ws().close();
      let waited = 0;
      while (FakeWS.instances.length === before && waited < 10000) {
        vi.advanceTimersByTime(100);
        waited += 100;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([500, 1000, 2000, 4000, 5000, 5000, 5000]);
    ws().push(hello(0)); // healthy again
    ws().close();
    let w = 0;
    const n = FakeWS.instances.length;
    while (FakeWS.instances.length === n) { vi.advanceTimersByTime(100); w += 100; }
    expect(w).toBe(500);
  });

  it('stop() prevents any reconnect', () => {
    client.start();
    client.stop();
    const n = FakeWS.instances.length;
    vi.advanceTimersByTime(60_000);
    expect(FakeWS.instances.length).toBe(n);
  });

  it('closes a silent (half-open) connection and pings before that', () => {
    client.start();
    ws().open();
    ws().push(hello(0));
    vi.advanceTimersByTime(21_000); // watchdog ticks every 5s
    expect(ws().sent.some((s) => JSON.parse(s).type === 'ping')).toBe(true);
    const first = ws();
    vi.advanceTimersByTime(10_000);
    expect(first.readyState).toBe(3);
    expect(client.status).toBe('reconnecting');
  });

  it('can resume from an app-provided seq on the very first connect', () => {
    const c = new LiveClient({
      matchId: 'demo', initialSeq: 90, WS: FakeWS as unknown as typeof WebSocket,
      baseUrl: () => 'ws://x', browserEvents: false,
    });
    c.start();
    expect(ws().url).toBe('ws://x/ws?matchId=demo&since=90');
    c.stop();
  });
});
