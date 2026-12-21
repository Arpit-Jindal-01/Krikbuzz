import type { BallRecord, ExtraType, WicketKind } from '@krik/shared';

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimSquad {
  teamId: string;
  /** Batting order, 11 names. */
  batters: string[];
  /** Bowlers in rotation order (>= 2). */
  bowlers: { name: string; style: string | null }[];
  keeper: string;
  /** Everyone who can field. */
  all: string[];
}

export interface SimConfig {
  maxOvers: number;
  maxWickets: number;
}

export type SimBall = Omit<BallRecord, 'seq'>;

export interface Upcoming {
  innings: number;
  over: number;
  /** True when the next over belongs to the next cycle (innings 1, over 0). */
  nextCycle: boolean;
}

function pickWeighted<T>(rng: Rng, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of items) {
    r -= w;
    if (r < 0) return v;
  }
  return items[items.length - 1][0];
}

const SPIN = /spin|orthodox/i;

/**
 * Generates a plausible T10-style match ball by ball. Pure + seedable: same seed, same match.
 * Pace: ~7-8 runs/over with a wide spread so all three prediction buckets occur regularly.
 */
export class MatchSim {
  innings = 1;
  over = 0;
  legalInOver = 0;
  deliveriesInOver = 0;
  legalBalls = 0;
  wkts = 0;
  runs = 0;
  target: number | null = null;
  firstInningsRuns = 0;
  done = false;
  forceWicketNext = false;

  striker = '';
  nonStriker = '';
  private nextBatter = 2;
  private batting: SimSquad;
  private bowling: SimSquad;
  private rotation: SimSquad['bowlers'] = [];

  constructor(
    private readonly first: SimSquad,
    private readonly second: SimSquad,
    private readonly rng: Rng,
    private readonly cfg: SimConfig,
  ) {
    this.batting = first;
    this.bowling = second;
    this.setupInnings();
  }

  private setupInnings() {
    this.over = 0;
    this.legalInOver = 0;
    this.deliveriesInOver = 0;
    this.legalBalls = 0;
    this.wkts = 0;
    this.runs = 0;
    this.nextBatter = 2;
    this.striker = this.batting.batters[0];
    this.nonStriker = this.batting.batters[1];
    this.rotation = this.bowling.bowlers.slice(0, 5);
  }

  get battingTeam() {
    return this.batting.teamId;
  }

  currentBowler(): string {
    return this.rotation[this.over % this.rotation.length].name;
  }

  upcoming(): Upcoming {
    if (this.done) return { innings: 1, over: 0, nextCycle: true };
    if (this.deliveriesInOver > 0) {
      if (this.over + 1 < this.cfg.maxOvers) return { innings: this.innings, over: this.over + 1, nextCycle: false };
      return this.innings === 1
        ? { innings: 2, over: 0, nextCycle: false }
        : { innings: 1, over: 0, nextCycle: true };
    }
    return { innings: this.innings, over: this.over, nextCycle: false };
  }

  result(): string | null {
    if (!this.done) return null;
    const chaseWon = this.runs >= (this.target ?? Infinity);
    if (chaseWon) return `${this.batting.teamId} won by ${this.cfg.maxWickets - this.wkts} wickets`;
    if (this.runs === (this.target ?? 0) - 1) return 'Match tied';
    return `${this.bowling.teamId} won by ${(this.target ?? 1) - 1 - this.runs} runs`;
  }

  /** Next delivery, or null once the match is over. */
  next(): SimBall | null {
    if (this.done) return null;
    const rng = this.rng;
    const bowlerName = this.currentBowler();
    const bowler = this.rotation[this.over % this.rotation.length];
    const { boundary, wicket } = this.factors();

    let legal = true;
    let extraType: ExtraType | null = null;
    let extras = 0;
    let runsBat = 0;
    let wicket_: SimBall['wicket'] = null;

    const forced = this.forceWicketNext;
    const roll = rng();
    if (!forced && roll < 0.035) {
      legal = false;
      extraType = 'wide';
      extras = rng() < 0.12 ? 2 : 1;
    } else if (!forced && roll < 0.05) {
      legal = false;
      extraType = 'noball';
      extras = 1;
      runsBat = pickWeighted(rng, [[0, 40], [1, 30], [2, 6], [4, 14], [6, 10]]);
    } else if (!forced && roll < 0.065) {
      extraType = rng() < 0.4 ? 'bye' : 'legbye';
      extras = rng() < 0.85 ? 1 : 2;
    } else if (forced || rng() < 0.045 * wicket) {
      this.forceWicketNext = false;
      wicket_ = this.makeWicket(bowler);
      if (wicket_.kind === 'runout') runsBat = rng() < 0.5 ? 0 : 1;
    } else {
      runsBat = pickWeighted(rng, [
        [0, 36], [1, 30], [2, 7.5], [3, 1], [4, 11 * boundary], [6, 6 * boundary],
      ]);
    }

    const ball: SimBall = {
      innings: this.innings,
      over: this.over,
      ballInOver: this.legalInOver + 1,
      legal,
      batter: this.striker,
      nonStriker: this.nonStriker,
      bowler: bowlerName,
      runsBat,
      extras,
      extraType,
      wicket: wicket_,
    };
    this.apply(ball);
    return ball;
  }

  private factors() {
    let boundary = 1;
    let wicket = 1;
    const o = this.over;
    if (o < 2) boundary *= 1.15;
    if (o >= this.cfg.maxOvers - 2) {
      boundary *= 1.3;
      wicket *= 1.25;
    }
    if (this.innings === 2 && this.target != null) {
      const ballsLeft = this.cfg.maxOvers * 6 - this.legalBalls;
      const rrr = ballsLeft > 0 ? (this.target - this.runs) / (ballsLeft / 6) : 99;
      if (rrr > 11) {
        boundary *= 1.3;
        wicket *= 1.2;
      } else if (rrr < 5) {
        boundary *= 0.8;
      }
    }
    return { boundary, wicket };
  }

  private makeWicket(bowler: SimSquad['bowlers'][number]): NonNullable<SimBall['wicket']> {
    const rng = this.rng;
    const kind: WicketKind = pickWeighted<WicketKind>(rng, [
      ['bowled', 25], ['caught', 45], ['lbw', 15], ['runout', 9],
      ['stumped', bowler.style && SPIN.test(bowler.style) ? 6 : 0],
    ]);
    const fieldersExclKeeperAndBowler = this.bowling.all.filter(
      (n) => n !== bowler.name && n !== this.bowling.keeper,
    );
    const randomFielder = () => fieldersExclKeeperAndBowler[Math.floor(rng() * fieldersExclKeeperAndBowler.length)];
    switch (kind) {
      case 'bowled':
      case 'lbw':
        return { kind, playerOut: this.striker, fielder: null };
      case 'stumped':
        return { kind, playerOut: this.striker, fielder: this.bowling.keeper };
      case 'caught': {
        const r = rng();
        const fielder = r < 0.08 ? bowler.name : r < 0.28 ? this.bowling.keeper : randomFielder();
        return { kind, playerOut: this.striker, fielder };
      }
      case 'runout':
        return {
          kind,
          playerOut: rng() < 0.6 ? this.striker : this.nonStriker,
          fielder: randomFielder(),
        };
      default:
        return { kind: 'bowled', playerOut: this.striker, fielder: null };
    }
  }

  private apply(b: SimBall) {
    const total = b.runsBat + b.extras;
    this.runs += total;
    this.deliveriesInOver++;

    // Runs physically run (for strike rotation).
    let ran = b.runsBat;
    if (b.extraType === 'bye' || b.extraType === 'legbye') ran += b.extras;
    else if (b.extraType === 'wide' || b.extraType === 'noball') ran += b.extras - 1;
    if (ran % 2 === 1 && !(b.wicket && b.wicket.kind === 'runout')) this.swap();

    if (b.wicket) {
      this.wkts++;
      if (this.wkts < this.cfg.maxWickets) {
        const incoming = this.batting.batters[this.nextBatter++];
        if (b.wicket.playerOut === this.striker) this.striker = incoming;
        else this.nonStriker = incoming;
      }
    }

    if (b.legal) {
      this.legalBalls++;
      this.legalInOver++;
      if (this.legalInOver === 6) {
        this.over++;
        this.legalInOver = 0;
        this.deliveriesInOver = 0;
        this.swap();
      }
    }

    const inningsOver =
      this.legalBalls >= this.cfg.maxOvers * 6 ||
      this.wkts >= this.cfg.maxWickets ||
      (this.innings === 2 && this.target != null && this.runs >= this.target);
    if (inningsOver) this.endInnings();
  }

  private swap() {
    [this.striker, this.nonStriker] = [this.nonStriker, this.striker];
  }

  private endInnings() {
    if (this.innings === 1) {
      this.firstInningsRuns = this.runs;
      this.target = this.runs + 1;
      this.innings = 2;
      this.batting = this.second;
      this.bowling = this.first;
      this.setupInnings();
    } else {
      this.done = true;
    }
  }
}
