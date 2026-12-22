import { scorecard, type BallRecord, type BowlerLine, type BatterLine, type Scorecard } from '@krik/shared';
import type { BallMsg } from './realtime';
import type { BallKind } from '../components/ui/Cricket';

export const toRecord = (b: BallMsg): BallRecord => ({
  seq: b.seq, innings: b.innings, over: b.over, ballInOver: b.ballInOver, legal: b.legal,
  batter: b.batter, nonStriker: b.nonStriker, bowler: b.bowler, runsBat: b.runsBat,
  extras: b.extras, extraType: b.extraType, wicket: b.wicket,
});

export const inningsBalls = (balls: readonly BallMsg[], innings: number) => balls.filter((b) => b.innings === innings);
export const currentInnings = (balls: readonly BallMsg[]) => (balls.length ? balls[balls.length - 1].innings : 1);
export const totalOf = (b: BallMsg) => b.runsBat + b.extras;

export function chipOf(b: BallMsg): BallKind {
  if (b.wicket) return 'W';
  switch (b.extraType) {
    case 'wide': return 'Wd';
    case 'noball': return 'Nb';
    case 'bye': return 'B';
    case 'legbye': return 'Lb';
    default: return b.runsBat;
  }
}

/** "17.2" for the 2nd legal ball of the 18th over. */
export const ballLabel = (b: Pick<BallMsg, 'over' | 'ballInOver'>) => `${b.over}.${b.ballInOver}`;

export type Celebration = 'six' | 'four' | 'wicket';
export function celebrationOf(b: BallMsg): Celebration | null {
  if (b.wicket) return 'wicket';
  if (b.runsBat === 6) return 'six';
  if (b.runsBat === 4) return 'four';
  return null;
}

/** Runs the batters physically ran on this delivery (boundaries are not run). */
function runsRun(b: BallMsg): number {
  if (b.runsBat === 4 || b.runsBat === 6) return 0;
  switch (b.extraType) {
    case 'bye': case 'legbye': return b.extras;
    case 'wide': return Math.max(0, b.extras - 1);
    default: return b.runsBat;
  }
}

/** Who is on strike for the NEXT ball, from the last ball alone (rotation on odd runs and at over end). */
export function crease(last: BallMsg | undefined): { striker: string; nonStriker: string; out: string | null } | null {
  if (!last) return null;
  let striker = last.batter;
  let non = last.nonStriker;
  if (runsRun(last) % 2 === 1) [striker, non] = [non, striker];
  if (last.legal && last.ballInOver === 6) [striker, non] = [non, striker];
  const out = last.wicket?.playerOut ?? null;
  return { striker, nonStriker: non, out };
}

export interface LiveView {
  card: Scorecard;
  batters: (BatterLine & { onStrike: boolean })[];
  bowler: BowlerLine | null;
  thisOver: BallMsg[];
  last6: BallMsg[];
  lastOver: { over: number; runs: number; wickets: number } | null;
}

export function liveView(inn: readonly BallMsg[], cfg: { maxOvers: number; maxWickets: number; target?: number | null }): LiveView | null {
  if (!inn.length) return null;
  const card = scorecard(inn.map(toRecord), cfg);
  const last = inn[inn.length - 1];
  const cr = crease(last)!;
  const atCrease = [cr.striker, cr.nonStriker].filter((n) => n !== cr.out);
  const batters = atCrease
    .map((name) => {
      const line = card.batting.find((l) => l.name === name);
      return line ? { ...line, onStrike: name === cr.striker } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  // At the end of an over the bowler changes, so show the one who bowled last.
  const bowler = card.bowling.find((l) => l.name === last.bowler) ?? null;
  const thisOver = inn.filter((b) => b.over === last.over);
  const last6 = inn.slice(-6);
  const prevOver = last.over - 1;
  const po = inn.filter((b) => b.over === prevOver);
  const lastOver = po.length
    ? { over: prevOver, runs: po.reduce((n, b) => n + totalOf(b), 0), wickets: po.filter((b) => b.wicket).length }
    : null;
  return { card, batters, bowler, thisOver, last6, lastOver };
}

export interface Recap { balls: number; runs: number; wickets: number; fours: number; sixes: number; /** The match being watched ended and another began. */ newMatch?: boolean }

/** Summary of ONLY the replayed balls (never the whole match). */
export function recapOf(missed: readonly BallMsg[]): Recap | null {
  if (!missed.length) return null;
  return {
    balls: missed.length,
    runs: missed.reduce((n, b) => n + totalOf(b), 0),
    wickets: missed.filter((b) => b.wicket).length,
    fours: missed.filter((b) => b.runsBat === 4).length,
    sixes: missed.filter((b) => b.runsBat === 6).length,
  };
}

export interface OverGroup { innings: number; over: number; balls: BallMsg[]; runs: number; wickets: number; score: string; bowler: string }

/** Group balls (ascending) into overs, newest group first when `newestFirst`. */
export function groupOvers(balls: readonly BallMsg[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (const b of balls) {
    let g = groups[groups.length - 1];
    if (!g || g.innings !== b.innings || g.over !== b.over) {
      g = { innings: b.innings, over: b.over, balls: [], runs: 0, wickets: 0, score: '', bowler: b.bowler };
      groups.push(g);
    }
    g.balls.push(b);
    g.runs += totalOf(b);
    if (b.wicket) g.wickets++;
    g.score = `${b.score.runs}/${b.score.wkts}`;
  }
  return groups;
}

export interface TeamRef { id: string; name: string; short: string; color: string }

export function battingTeamOf(meta: { battingFirst: string; teams: { a: TeamRef; b: TeamRef } }, innings: number): TeamRef {
  const first = meta.battingFirst === meta.teams.a.id ? meta.teams.a : meta.teams.b;
  const second = first === meta.teams.a ? meta.teams.b : meta.teams.a;
  return innings === 1 ? first : second;
}

/** Result line for a finished chase; null while the match is still in progress. */
export function resultOf(
  meta: { battingFirst: string; config: { maxWickets: number }; teams: { a: TeamRef; b: TeamRef } },
  last: Pick<BallMsg, 'innings' | 'score'> | undefined,
): string | null {
  if (!last || last.innings !== 2 || !last.score.complete) return null;
  const chasing = battingTeamOf(meta, 2);
  const defending = battingTeamOf(meta, 1);
  const target = last.score.target ?? 0;
  if (last.score.runs >= target) {
    const w = meta.config.maxWickets - last.score.wkts;
    return `${chasing.name} won by ${w} wicket${w === 1 ? '' : 's'}`;
  }
  if (last.score.runs === target - 1) return 'Match tied';
  const r = target - 1 - last.score.runs;
  return `${defending.name} won by ${r} run${r === 1 ? '' : 's'}`;
}

/** Plain, data-only description used until (or instead of) a commentary line exists. */
export function describeBall(b: BallMsg): string {
  const kinds: Record<string, string> = { bowled: 'bowled', caught: 'caught', lbw: 'lbw', stumped: 'stumped', runout: 'run out', hitwicket: 'hit wicket' };
  if (b.wicket) return `${b.bowler} to ${b.batter}, OUT! ${b.wicket.playerOut} ${kinds[b.wicket.kind] ?? b.wicket.kind}.`;
  const n = (x: number) => `${x} run${x === 1 ? '' : 's'}`;
  if (b.extraType === 'wide') return `${b.bowler} to ${b.batter}, wide, ${n(b.extras)}.`;
  if (b.extraType === 'noball') return `${b.bowler} to ${b.batter}, no ball${b.runsBat ? ` and ${n(b.runsBat)} off the bat` : ''}.`;
  if (b.extraType) return `${b.bowler} to ${b.batter}, ${b.extraType === 'bye' ? 'byes' : 'leg byes'}, ${n(b.extras)}.`;
  if (b.runsBat === 6) return `${b.bowler} to ${b.batter}, SIX!`;
  if (b.runsBat === 4) return `${b.bowler} to ${b.batter}, FOUR!`;
  return `${b.bowler} to ${b.batter}, ${b.runsBat === 0 ? 'no run' : n(b.runsBat)}.`;
}
