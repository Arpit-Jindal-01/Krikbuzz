import type { CommentaryValue } from '../ai/commentary.js';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { Db } from '../db/index.js';
import { ballsSince, matchExists, type WireBall } from '../services/balls.js';
import { matchChannel, type Bus } from './bus.js';

interface Client {
  ws: WebSocket;
  /** Highest ball seq delivered to this client. */
  lastSeq: number;
  /** False while replaying: live messages queue up and are flushed (deduped) afterwards. */
  ready: boolean;
  queue: { raw: string; seq: number | null }[];
  alive: boolean;
  since: number;
}

interface Room {
  matchId: string;
  clients: Set<Client>;
  ring: WireBall[];
  lastSeq: number;
  lastPhase: string | null;
  unsub: () => void;
}

const RING_SIZE = 600;
const REPLAY_PAGE = 1000;
const MAX_BUFFERED = 1_000_000;

export class Hub {
  readonly wss = new WebSocketServer({ noServer: true });
  private rooms = new Map<string, Room>();
  private heartbeat: NodeJS.Timeout | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  private presenceDirty = new Set<string>();

  constructor(
    private readonly db: Db,
    private readonly bus: Bus,
  ) {}

  /** Subscribe to the bus for a match so ring buffer + phase state are warm before anyone connects. */
  async watch(matchId: string): Promise<Room> {
    let room = this.rooms.get(matchId);
    if (room) return room;
    const { rows } = await this.db.query<{ last_seq: number }>('SELECT last_seq FROM matches WHERE id=$1', [matchId]);
    room = {
      matchId, clients: new Set(), ring: [], lastSeq: rows[0]?.last_seq ?? 0, lastPhase: null,
      unsub: () => {},
    };
    const r = room;
    room.unsub = this.bus.subscribe(matchChannel(matchId), (raw) => this.onBus(r, raw));
    this.rooms.set(matchId, room);
    return room;
  }

  async watchAll(): Promise<void> {
    const { rows } = await this.db.query<{ id: string }>('SELECT id FROM matches');
    for (const m of rows) await this.watch(m.id);
  }

  start(): void {
    this.heartbeat = setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const c of room.clients) {
          if (!c.alive) {
            c.ws.terminate();
            continue;
          }
          c.alive = false;
          c.ws.ping();
        }
      }
    }, 20_000);
    this.presenceTimer = setInterval(() => this.flushPresence(), 1000);
  }

  async close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.presenceTimer) clearInterval(this.presenceTimer);
    for (const room of this.rooms.values()) {
      room.unsub();
      for (const c of room.clients) c.ws.terminate();
    }
    this.rooms.clear();
    this.wss.close();
  }

  viewers(matchId: string): number {
    return this.rooms.get(matchId)?.clients.size ?? 0;
  }

  /** Fans who joined recently. A tab left open for hours must not keep spending the AI budget. */
  recentViewers(matchId: string, withinMs = 10 * 60_000): number {
    const from = Date.now() - withinMs;
    let n = 0;
    for (const c of this.rooms.get(matchId)?.clients ?? []) if (c.since >= from) n++;
    return n;
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    (socket as unknown as { setNoDelay?: (v: boolean) => void }).setNoDelay?.(true);
    const matchId = url.searchParams.get('matchId') ?? 'demo';
    const sinceParam = url.searchParams.get('since');
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      void this.onConnect(ws, matchId, sinceParam).catch((e) => {
        console.error('[hub] connect failed', e);
        ws.close(1011, 'internal error');
      });
    });
  }

  private async onConnect(ws: WebSocket, matchId: string, sinceParam: string | null) {
    // Attach every socket listener synchronously, BEFORE any await: a client may send (e.g. ping)
    // the instant the socket opens, and events with no listener are dropped.
    const client: Client = { ws, lastSeq: 0, ready: false, queue: [], alive: true, since: Date.now() };
    let room: Room | null = null;
    let gone = false;
    ws.on('pong', () => (client.alive = true));
    ws.on('message', (data) => this.onClientMessage(client, data.toString()));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      gone = true;
      if (room) {
        room.clients.delete(client);
        this.presenceDirty.add(room.matchId);
      }
    });

    if (!(await matchExists(this.db, matchId))) {
      ws.send(JSON.stringify({ type: 'error', code: 'match_not_found', error: 'Match not found' }));
      ws.close(4404, 'match not found');
      return;
    }
    const since = sinceParam == null ? null : Number(sinceParam);
    if (since != null && (!Number.isInteger(since) || since < 0)) {
      ws.send(JSON.stringify({ type: 'error', code: 'invalid_since', error: 'since must be a non-negative integer' }));
      ws.close(4400, 'invalid since');
      return;
    }

    room = await this.watch(matchId);
    if (gone) return;
    // Join FIRST (queueing live messages), then replay, then flush: nothing can fall in the gap.
    client.lastSeq = since ?? 0;
    room.clients.add(client);
    this.presenceDirty.add(matchId);

    const { rows } = await this.db.query<{ last_seq: number }>('SELECT last_seq FROM matches WHERE id=$1', [matchId]);
    const lastSeq = rows[0]?.last_seq ?? 0;
    ws.send(JSON.stringify({ type: 'hello', matchId, lastSeq, viewers: room.clients.size, serverTime: Date.now() }));
    if (room.lastPhase) ws.send(room.lastPhase);

    if (since != null) {
      let cursor = since;
      for (;;) {
        const page = await this.replayPage(room, cursor);
        for (const b of page) {
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send(JSON.stringify(b));
          client.lastSeq = b.seq;
        }
        if (page.length < REPLAY_PAGE) break;
        cursor = page[page.length - 1].seq;
      }
    } else {
      client.lastSeq = lastSeq;
    }

    // Flush anything that arrived during replay, skipping balls already delivered.
    for (const q of client.queue) this.deliver(client, q.raw, q.seq);
    client.queue = [];
    client.ready = true;
  }

  private async replayPage(room: Room, since: number): Promise<WireBall[]> {
    const first = room.ring[0];
    // The ring covers (since, now] only if it reaches back to since+1.
    if (first && first.seq <= since + 1) {
      return room.ring.filter((b) => b.seq > since).slice(0, REPLAY_PAGE);
    }
    return ballsSince(this.db, room.matchId, since, REPLAY_PAGE);
  }

  private onBus(room: Room, raw: string) {
    let msg: { type?: string; seq?: number; commentary?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    let seq: number | null = null;
    if (msg.type === 'ball' && typeof msg.seq === 'number') {
      seq = msg.seq;
      if (room.lastSeq > 0 && seq > room.lastSeq + 1) {
        // A pub/sub message was lost (Redis blip). The ring would have a hole, so drop it and make clients
        // reconnect: they replay from the database with their own `since`, which is always complete.
        room.ring = [];
        for (const c of room.clients) c.ws.terminate();
        room.clients.clear();
      }
      room.lastSeq = Math.max(room.lastSeq, seq);
      room.ring.push(msg as WireBall);
      if (room.ring.length > RING_SIZE) room.ring.shift();
    } else if (msg.type === 'commentary' && typeof msg.seq === 'number') {
      const b = room.ring.find((x) => x.seq === msg.seq) as WireBall | undefined;
      const m = msg as unknown as CommentaryValue;
      if (b) b.commentary = { en: m.en, hi: m.hi, hinglish: m.hinglish, source: m.source };
    } else if (msg.type === 'phase') {
      room.lastPhase = raw;
    }
    // Serialised once above; every client gets the same string.
    for (const c of room.clients) {
      if (c.ready) this.deliver(c, raw, seq);
      else c.queue.push({ raw, seq });
    }
  }

  private deliver(c: Client, raw: string, seq: number | null) {
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (seq != null) {
      if (seq <= c.lastSeq) return; // already replayed
      c.lastSeq = seq;
    }
    if (c.ws.bufferedAmount > MAX_BUFFERED) {
      c.ws.terminate(); // too slow: it will reconnect with since=lastSeq and catch up
      return;
    }
    c.ws.send(raw);
  }

  private onClientMessage(c: Client, text: string) {
    try {
      const m = JSON.parse(text);
      if (m?.type === 'ping') c.ws.send(JSON.stringify({ type: 'pong', t: m.t ?? null, s: Date.now() }));
    } catch {
      /* ignore */
    }
  }

  private flushPresence() {
    for (const id of this.presenceDirty) {
      const room = this.rooms.get(id);
      if (!room) continue;
      const raw = JSON.stringify({ type: 'presence', matchId: id, count: room.clients.size });
      for (const c of room.clients) if (c.ready) this.deliver(c, raw, null);
    }
    this.presenceDirty.clear();
  }
}
