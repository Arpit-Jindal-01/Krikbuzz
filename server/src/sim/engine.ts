import type { Db } from '../db/index.js';
import type { Bus } from '../realtime/bus.js';
import { matchChannel } from '../realtime/bus.js';
import { appendBall, type WireBall } from '../services/balls.js';
import { MatchSim, mulberry32, type Rng, type SimSquad } from './model.js';

export interface PhaseMsg {
  type: 'phase';
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  state: 'open' | 'locked' | 'void';
  /** Estimate (epoch ms) of when the over starts and predictions lock. */
  closesAt: number;
}

export interface EngineDeps {
  db: Db;
  bus: Bus | null;
  matchId: string;
  ballMs?: number;
  rng?: Rng;
  /** Called after each ball is committed and published (commentary, scoring, notifications). */
  onBall?: (ball: WireBall) => void | Promise<void>;
  onPhase?: (p: PhaseMsg) => void | Promise<void>;
}

export type EngineStatus = 'stopped' | 'running' | 'paused';

interface OverKey { cycle: number; innings: number; over: number }
const keyOf = (k: OverKey) => `${k.cycle}:${k.innings}:${k.over}`;

export async function loadSquads(db: Db, matchId: string) {
  const { rows: m } = await db.query<{ team_a: string; team_b: string }>(
    'SELECT team_a, team_b FROM matches WHERE id=$1',
    [matchId],
  );
  if (!m[0]) throw new Error(`match ${matchId} not found`);
  const build = async (teamId: string): Promise<SimSquad> => {
    const { rows } = await db.query<{ name: string; role: string; bowling_style: string | null }>(
      'SELECT name, role, bowling_style FROM players WHERE team_id=$1 ORDER BY batting_order',
      [teamId],
    );
    const bowlers = [
      ...rows.filter((p) => p.role === 'bowl'),
      ...rows.filter((p) => p.role === 'ar'),
    ].map((p) => ({ name: p.name, style: p.bowling_style }));
    return {
      teamId,
      batters: rows.map((p) => p.name),
      bowlers,
      keeper: rows.find((p) => p.role === 'wk')?.name ?? rows[3].name,
      all: rows.map((p) => p.name),
    };
  };
  return { a: await build(m[0].team_a), b: await build(m[0].team_b), teamA: m[0].team_a, teamB: m[0].team_b };
}

/** Drives one match: a ball every `ballMs`, forever (new cycle after each result). */
export class MatchEngine {
  status: EngineStatus = 'stopped';
  cycle = 0;
  private sim: MatchSim | null = null;
  private open: OverKey | null = null;
  private timer: NodeJS.Timeout | null = null;
  private nextAt = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly ballMs: number;
  private readonly rng: Rng;
  private squads: Awaited<ReturnType<typeof loadSquads>> | null = null;
  private maxOvers = 10;
  private maxWickets = 10;

  constructor(private readonly d: EngineDeps) {
    this.ballMs = d.ballMs ?? 2500;
    this.rng = d.rng ?? mulberry32(Date.now() & 0xffffffff);
  }

  /** Serialise everything that mutates the match (ticks, skip, reset, force). */
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => {});
    return run;
  }

  async start(): Promise<void> {
    if (this.status === 'running') return;
    this.squads ??= await loadSquads(this.d.db, this.d.matchId);
    if (!this.sim) await this.locked(() => this.startCycle());
    this.status = 'running';
    this.nextAt = Date.now() + this.ballMs;
    this.schedule();
  }

  pause(): void {
    this.status = 'paused';
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  resume(): void {
    if (this.status === 'running') return;
    this.status = 'running';
    this.nextAt = Date.now() + this.ballMs;
    this.schedule();
  }

  stop(): void {
    this.pause();
    this.status = 'stopped';
  }

  async reset(): Promise<void> {
    await this.locked(async () => {
      if (this.open) await this.publishPhase('void', this.open);
      this.open = null;
      await this.startCycle();
    });
  }

  /** The over currently accepting predictions (null while none is open). */
  openOver(): OverKey | null {
    return this.open ? { ...this.open } : null;
  }

  forceWicket(): void {
    if (this.sim) this.sim.forceWicketNext = true;
  }

  /** Emit n balls immediately (ignores pacing). */
  async skip(n: number): Promise<WireBall[]> {
    return this.locked(async () => {
      this.squads ??= await loadSquads(this.d.db, this.d.matchId);
      if (!this.sim) await this.startCycle();
      const out: WireBall[] = [];
      for (let i = 0; i < n; i++) {
        const w = await this.emitBall();
        if (w) out.push(w);
      }
      return out;
    });
  }

  /** Play the current cycle to its result without waiting (used to seed finished matches). */
  async runCycleToEnd(): Promise<number> {
    return this.locked(async () => {
      this.squads ??= await loadSquads(this.d.db, this.d.matchId);
      if (!this.sim) await this.startCycle();
      let n = 0;
      while (this.sim && !this.sim.done) {
        await this.emitBall();
        n++;
      }
      return n;
    });
  }

  info() {
    return {
      status: this.status,
      cycle: this.cycle,
      innings: this.sim?.innings ?? null,
      over: this.sim?.over ?? null,
      ballMs: this.ballMs,
    };
  }

  private schedule() {
    if (this.status !== 'running') return;
    const delay = Math.max(0, this.nextAt - Date.now());
    this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async tick() {
    if (this.status !== 'running') return;
    const started = Date.now();
    try {
      await this.locked(() => this.emitBall());
    } catch (e) {
      console.error(`[engine:${this.d.matchId}] tick failed`, e);
    }
    // Paced from this ball, not from an ideal clock: a slow tick must not make the next gap shorter.
    this.nextAt = started + this.ballMs;
    this.schedule();
  }

  private async startCycle(): Promise<void> {
    const { db, matchId } = this.d;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ cycle: number; last_seq: number; config: { maxOvers: number; maxWickets: number } }>(
        'SELECT cycle, last_seq, config FROM matches WHERE id=$1 FOR UPDATE',
        [matchId],
      );
      const m = rows[0];
      const cycle = m.last_seq > 0 ? m.cycle + 1 : m.cycle;
      const battingFirst = cycle % 2 === 0 ? this.squads!.teamA : this.squads!.teamB;
      await client.query(
        `UPDATE matches SET cycle=$2, config = config || $3::jsonb WHERE id=$1`,
        [matchId, cycle, JSON.stringify({ battingFirst })],
      );
      await client.query('COMMIT');
      this.cycle = cycle;
      this.maxOvers = m.config.maxOvers;
      this.maxWickets = m.config.maxWickets;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    const s = this.squads!;
    const [first, second] = this.cycle % 2 === 0 ? [s.a, s.b] : [s.b, s.a];
    this.sim = new MatchSim(first, second, this.rng, { maxOvers: this.maxOvers, maxWickets: this.maxWickets });
    // Over 0 of a fresh cycle is predictable from the start (unless the previous cycle already opened it).
    if (!this.open || this.open.cycle !== this.cycle) {
      const up = { cycle: this.cycle, innings: 1, over: 0 };
      this.open = up;
      await this.publishPhase('open', up, this.ballMs);
    }
  }

  private async emitBall(): Promise<WireBall | null> {
    let sim = this.sim;
    if (!sim) return null;
    if (sim.done) {
      await this.startCycle();
      sim = this.sim!;
    }
    const ball = sim.next();
    if (!ball) return null;
    const wire = await appendBall(this.d.db, this.d.bus, this.d.matchId, ball);
    await this.updatePhases(wire, sim);
    if (this.d.onBall) {
      try {
        await this.d.onBall(wire);
      } catch (e) {
        console.error(`[engine:${this.d.matchId}] onBall failed`, e);
      }
    }
    return wire;
  }

  private async updatePhases(wire: WireBall, sim: MatchSim) {
    const c = wire.cycle;
    const started: OverKey = { cycle: c, innings: wire.innings, over: wire.over };
    if (this.open && keyOf(this.open) === keyOf(started)) {
      await this.publishPhase('locked', this.open);
      this.open = null;
    }
    const upc = sim.upcoming();
    const up: OverKey = { cycle: upc.nextCycle ? c + 1 : c, innings: upc.innings, over: upc.over };
    if (this.open && keyOf(this.open) !== keyOf(up)) {
      await this.publishPhase('void', this.open);
      this.open = null;
    }
    if (!this.open) {
      this.open = up;
      const remaining = sim.deliveriesInOver > 0 ? 6 - sim.legalInOver : 1;
      await this.publishPhase('open', up, remaining * this.ballMs);
    }
  }

  private async publishPhase(state: PhaseMsg['state'], k: OverKey, inMs = 0) {
    const msg: PhaseMsg = {
      type: 'phase', matchId: this.d.matchId, ...k, state, closesAt: Date.now() + inMs,
    };
    if (this.d.bus) await this.d.bus.publish(matchChannel(this.d.matchId), JSON.stringify(msg));
    if (this.d.onPhase) {
      try {
        await this.d.onPhase(msg);
      } catch (e) {
        console.error(`[engine:${this.d.matchId}] onPhase failed`, e);
      }
    }
  }
}
