import type { WicketKind } from '@krik/shared';
/**
 * Resilient WebSocket client for a match.
 *  - reconnects with backoff, always sending since=<last seq> so the server replays what was missed
 *  - dedupes by seq (a ball is delivered to the app at most once, in order)
 *  - marks replayed balls so the UI can update silently (no celebrations) and builds a catch-up summary
 *  - detects half-open sockets via activity timeout + ping
 */
export type ConnStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';

export interface BallMsg {
  type: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicket: { kind: WicketKind; playerOut: string; fielder?: string | null } | null;
  score: {
    runs: number; wkts: number; overs: string; rr: number; legalBalls: number; extras: number;
    target?: number; runsNeeded?: number; ballsLeft?: number; rrr?: number; complete: boolean;
  };
  commentary: { en: string; hi?: string; hinglish?: string; source: 'ai' | 'template' } | null;
  ts: number;
}

export type LiveEvent =
  | { type: 'status'; status: ConnStatus }
  | { type: 'ball'; ball: BallMsg; replay: boolean }
  /** Fired when the client has caught up. `missed` is non-empty after a reconnect that replayed balls. */
  | { type: 'synced'; missed: BallMsg[]; resumed: boolean }
  | { type: 'message'; msg: { type: string; [k: string]: unknown } };

export interface LiveClientOptions {
  matchId: string;
  /** Resume point if the app already holds balls up to this seq. */
  initialSeq?: number | null;
  WS?: typeof WebSocket;
  baseUrl?: () => string;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  now?: () => number;
  random?: () => number;
  browserEvents?: boolean;
}

const STALE_PING_MS = 15_000;
const STALE_CLOSE_MS = 25_000;

export class LiveClient {
  lastSeq: number | null;
  status: ConnStatus = 'connecting';
  private ws: WebSocket | null = null;
  private attempts = 0;
  private stopped = true;
  private hadConnection = false;
  private catching = false;
  private catchUpTo = 0;
  private missed: BallMsg[] = [];
  private reconnectTimer: unknown = null;
  private watchdog: unknown = null;
  private lastActivity = 0;
  private listeners = new Set<(e: LiveEvent) => void>();
  private cleanup: (() => void)[] = [];

  private readonly WSImpl: typeof WebSocket;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(private readonly opts: LiveClientOptions) {
    this.lastSeq = opts.initialSeq ?? null;
    this.WSImpl = opts.WS ?? WebSocket;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
  }

  on(fn: (e: LiveEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: LiveEvent) {
    for (const l of [...this.listeners]) l(e);
  }

  private setStatus(s: ConnStatus) {
    if (this.status === s) return;
    this.status = s;
    this.emit({ type: 'status', status: s });
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    if (this.opts.browserEvents ?? typeof window !== 'undefined') this.bindBrowserEvents();
    this.connect();
    this.watchdog = this.setTimer(() => this.checkAlive(), 5000);
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) this.clearTimer(this.reconnectTimer);
    if (this.watchdog) this.clearTimer(this.watchdog);
    this.reconnectTimer = this.watchdog = null;
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
    this.ws?.close();
    this.ws = null;
  }

  /** Demo/debug aid: drop the socket and keep it down for `ms` so balls are missed, then reconnect with since=lastSeq. */
  simulateOutage(ms: number) {
    if (this.stopped || !this.ws) return;
    if (this.reconnectTimer) this.clearTimer(this.reconnectTimer);
    this.reconnectTimer = this.setTimer(() => {
      this.reconnectTimer = null;
      this.connect();
    }, ms);
    this.ws.close();
  }

  private url(): string {
    const base =
      this.opts.baseUrl?.() ??
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
    const since = this.lastSeq != null ? `&since=${this.lastSeq}` : '';
    return `${base}/ws?matchId=${encodeURIComponent(this.opts.matchId)}${since}`;
  }

  private connect() {
    if (this.stopped) return;
    this.setStatus(this.hadConnection ? 'reconnecting' : 'connecting');
    const ws = new this.WSImpl(this.url());
    this.ws = ws;
    this.lastActivity = this.now();
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.lastActivity = this.now();
      let msg: { type: string; [k: string]: unknown };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.catching = false;
      if (this.stopped) return;
      this.setStatus(this.isOffline() ? 'offline' : 'reconnecting');
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private isOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  private scheduleReconnect(immediate = false) {
    if (this.stopped || this.reconnectTimer) return;
    const base = Math.min(5000, 500 * 2 ** this.attempts);
    const delay = immediate ? 0 : base + Math.floor(this.random() * 300);
    this.attempts++;
    this.reconnectTimer = this.setTimer(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  /** Force a reconnect attempt now (network came back / tab became visible). */
  private reconnectNow() {
    if (this.stopped) return;
    if (this.ws && this.ws.readyState === 1) {
      if (this.now() - this.lastActivity <= STALE_PING_MS) return;
      // Looks open but has been silent (app was suspended): replace it now instead of waiting for the watchdog.
      const dead = this.ws;
      this.ws = null;
      this.catching = false;
      dead.close();
      this.setStatus('reconnecting');
    }
    if (this.reconnectTimer) {
      this.clearTimer(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.attempts = 0;
    this.scheduleReconnect(true);
  }

  private checkAlive() {
    if (this.stopped) return;
    const idle = this.now() - this.lastActivity;
    if (this.ws && this.ws.readyState === 1) {
      if (idle > STALE_CLOSE_MS) this.ws.close();
      else if (idle > STALE_PING_MS) this.ws.send(JSON.stringify({ type: 'ping', t: this.now() }));
    }
    this.watchdog = this.setTimer(() => this.checkAlive(), 5000);
  }

  private onMessage(msg: { type: string; [k: string]: unknown }) {
    switch (msg.type) {
      case 'hello': {
        this.attempts = 0;
        const serverLast = Number(msg.lastSeq ?? 0);
        const resumed = this.hadConnection;
        this.hadConnection = true;
        this.setStatus('online');
        this.missed = [];
        if (this.lastSeq == null) {
          this.lastSeq = serverLast;
          this.catching = false;
        } else if (serverLast > this.lastSeq) {
          this.catching = true;
          this.catchUpTo = serverLast;
        } else {
          this.catching = false;
        }
        if (!this.catching) this.emit({ type: 'synced', missed: [], resumed });
        this.emit({ type: 'message', msg });
        return;
      }
      case 'ball': {
        const ball = msg as unknown as BallMsg;
        if (this.lastSeq != null && ball.seq <= this.lastSeq) return; // duplicate
        this.lastSeq = ball.seq;
        const replay = this.catching;
        if (replay) this.missed.push(ball);
        this.emit({ type: 'ball', ball, replay });
        if (replay && ball.seq >= this.catchUpTo) {
          this.catching = false;
          const missed = this.missed;
          this.missed = [];
          this.emit({ type: 'synced', missed, resumed: true });
        }
        return;
      }
      case 'pong':
        return;
      default:
        this.emit({ type: 'message', msg });
    }
  }

  private bindBrowserEvents() {
    const onOnline = () => this.reconnectNow();
    const onOffline = () => this.setStatus('offline');
    const onVisible = () => {
      if (document.visibilityState === 'visible') this.reconnectNow();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    this.cleanup.push(
      () => window.removeEventListener('online', onOnline),
      () => window.removeEventListener('offline', onOffline),
      () => document.removeEventListener('visibilitychange', onVisible),
    );
  }
}
