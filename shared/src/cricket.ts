/** Core cricket types + pure logic. Rules: SPEC §5. `over` is 0-based (ball "17.2" = over 17, 2nd legal ball). */

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'stumped' | 'runout' | 'hitwicket';

export interface Wicket {
  kind: WicketKind;
  playerOut: string;
  fielder?: string | null;
}

export interface BallRecord {
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  /** Total extra runs on this ball (includes the 1 penalty for wide / no-ball). */
  extras: number;
  extraType: ExtraType | null;
  wicket: Wicket | null;
}

export interface ScoreConfig {
  maxOvers: number;
  maxWickets: number;
  target?: number | null;
}

export interface Scoreboard {
  runs: number;
  wkts: number;
  legalBalls: number;
  /** "12.3" style, legal balls only. */
  overs: string;
  /** Run rate, 2 decimals. 0 before the first legal ball. */
  rr: number;
  extras: number;
  target?: number;
  runsNeeded?: number;
  ballsLeft?: number;
  /** Required run rate, 2 decimals. */
  rrr?: number;
  complete: boolean;
}

export const DEFAULT_CONFIG: ScoreConfig = { maxOvers: 10, maxWickets: 10 };

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const formatOvers = (legalBalls: number) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const ballTotal = (b: Pick<BallRecord, 'runsBat' | 'extras'>) => b.runsBat + b.extras;

export function scoreboard(balls: readonly BallRecord[], cfg: ScoreConfig = DEFAULT_CONFIG): Scoreboard {
  let runs = 0;
  let wkts = 0;
  let legalBalls = 0;
  let extras = 0;
  for (const b of balls) {
    runs += ballTotal(b);
    extras += b.extras;
    if (b.legal) legalBalls++;
    if (b.wicket) wkts++;
  }
  const totalBalls = cfg.maxOvers * 6;
  const s: Scoreboard = {
    runs,
    wkts,
    legalBalls,
    overs: formatOvers(legalBalls),
    rr: legalBalls > 0 ? round2(runs / (legalBalls / 6)) : 0,
    extras,
    complete: false,
  };
  if (cfg.target != null) {
    const ballsLeft = Math.max(0, totalBalls - legalBalls);
    const runsNeeded = Math.max(0, cfg.target - runs);
    s.target = cfg.target;
    s.runsNeeded = runsNeeded;
    s.ballsLeft = ballsLeft;
    if (ballsLeft > 0) s.rrr = round2(runsNeeded / (ballsLeft / 6));
  }
  s.complete =
    legalBalls >= totalBalls || wkts >= cfg.maxWickets || (cfg.target != null && runs >= cfg.target);
  return s;
}

/** Runs charged to the bowler (byes / leg byes are not). */
export function bowlerRuns(b: BallRecord): number {
  if (b.extraType === 'bye' || b.extraType === 'legbye') return b.runsBat;
  return b.runsBat + b.extras;
}

const BOWLER_WICKETS: WicketKind[] = ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'];

export function howOut(w: Wicket, bowler: string): string {
  switch (w.kind) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'caught':
      return w.fielder && w.fielder !== bowler ? `c ${w.fielder} b ${bowler}` : `c & b ${bowler}`;
    case 'stumped':
      return `st ${w.fielder ?? '†'} b ${bowler}`;
    case 'hitwicket':
      return `hit wicket b ${bowler}`;
    case 'runout':
      return w.fielder ? `run out (${w.fielder})` : 'run out';
  }
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  howOut: string | null;
}

export interface BowlerLine {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  dots: number;
}

export interface FallOfWicket {
  wicketNo: number;
  runs: number;
  overs: string;
  player: string;
}

export interface Partnership {
  batters: [string, string];
  runs: number;
  balls: number;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface Scorecard {
  batting: BatterLine[];
  bowling: BowlerLine[];
  extras: ExtrasBreakdown;
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  currentPartnership: Partnership | null;
  total: Scoreboard;
}

/** Derive a single innings' scorecard from its balls (ascending seq). */
export function scorecard(balls: readonly BallRecord[], cfg: ScoreConfig = DEFAULT_CONFIG): Scorecard {
  const batters = new Map<string, BatterLine>();
  const bowlers = new Map<string, BowlerLine & { overRuns: Map<number, { runs: number; balls: number }> }>();
  const extras: ExtrasBreakdown = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
  const fow: FallOfWicket[] = [];
  const partnerships: Partnership[] = [];

  const touch = (name: string) => {
    let l = batters.get(name);
    if (!l) {
      l = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, howOut: null };
      batters.set(name, l);
    }
    return l;
  };

  let runs = 0;
  let legalBalls = 0;
  let pair: Partnership | null = null;

  for (const b of balls) {
    touch(b.nonStriker);
    const bat = touch(b.batter);
    const total = ballTotal(b);
    runs += total;
    if (b.legal) legalBalls++;

    if (!pair || !(pair.batters.includes(b.batter) && pair.batters.includes(b.nonStriker))) {
      pair = { batters: [b.batter, b.nonStriker], runs: 0, balls: 0 };
      partnerships.push(pair);
    }
    pair.runs += total;
    if (b.legal) pair.balls++;

    if (b.extraType !== 'wide') bat.balls++;
    const offBat = b.extraType === 'bye' || b.extraType === 'legbye' ? 0 : b.runsBat;
    bat.runs += offBat;
    if (offBat === 4) bat.fours++;
    if (offBat === 6) bat.sixes++;

    if (b.extraType === 'wide') extras.wides += b.extras;
    else if (b.extraType === 'noball') extras.noBalls += b.extras;
    else if (b.extraType === 'bye') extras.byes += b.extras;
    else if (b.extraType === 'legbye') extras.legByes += b.extras;
    extras.total += b.extras;

    let bw = bowlers.get(b.bowler);
    if (!bw) {
      bw = {
        name: b.bowler, legalBalls: 0, overs: '0.0', maidens: 0, runs: 0, wickets: 0, economy: 0, dots: 0,
        overRuns: new Map(),
      };
      bowlers.set(b.bowler, bw);
    }
    const charged = bowlerRuns(b);
    bw.runs += charged;
    if (b.legal) bw.legalBalls++;
    if (b.legal && total === 0) bw.dots++;
    const o = bw.overRuns.get(b.over) ?? { runs: 0, balls: 0 };
    o.runs += charged;
    if (b.legal) o.balls++;
    bw.overRuns.set(b.over, o);

    if (b.wicket) {
      const out = touch(b.wicket.playerOut);
      out.out = true;
      out.howOut = howOut(b.wicket, b.bowler);
      if (BOWLER_WICKETS.includes(b.wicket.kind)) bw.wickets++;
      fow.push({
        wicketNo: fow.length + 1,
        runs,
        overs: formatOvers(legalBalls),
        player: b.wicket.playerOut,
      });
    }
  }

  for (const l of batters.values()) l.strikeRate = l.balls ? round2((l.runs / l.balls) * 100) : 0;
  const bowling: BowlerLine[] = [...bowlers.values()].map(({ overRuns, ...bw }) => {
    let maidens = 0;
    for (const o of overRuns.values()) if (o.balls === 6 && o.runs === 0) maidens++;
    return {
      ...bw,
      maidens,
      overs: formatOvers(bw.legalBalls),
      economy: bw.legalBalls ? round2(bw.runs / (bw.legalBalls / 6)) : 0,
    };
  });

  const total = scoreboard(balls, cfg);
  const last = partnerships[partnerships.length - 1] ?? null;
  const lastBall = balls[balls.length - 1];
  const currentPartnership = last && !(lastBall?.wicket && !total.complete) ? last : null;

  return {
    batting: [...batters.values()],
    bowling,
    extras,
    fallOfWickets: fow,
    partnerships,
    currentPartnership,
    total,
  };
}

/** Over-by-over runs for an innings: map over -> total runs scored (incl. extras). */
export function runsByOver(balls: readonly BallRecord[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const b of balls) m.set(b.over, (m.get(b.over) ?? 0) + ballTotal(b));
  return m;
}

export type Bucket = '0-5' | '6-10' | '11+';
export const BUCKETS: readonly Bucket[] = ['0-5', '6-10', '11+'];

export function bucketOf(runs: number): Bucket {
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
}

/** SPEC §5: exact bucket = 10, adjacent bucket = 3, else 0. */
export function predictionPoints(predicted: Bucket, actualRuns: number): number {
  const a = BUCKETS.indexOf(bucketOf(actualRuns));
  const p = BUCKETS.indexOf(predicted);
  const d = Math.abs(a - p);
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}
