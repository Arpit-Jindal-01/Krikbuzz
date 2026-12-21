import { scoreboard, scorecard, type BallRecord, type ScoreConfig } from '@krik/shared';

/**
 * Deterministic answers. The LLM never computes anything: it only picks one of these tools and,
 * optionally, rewords the `facts` it returns. `text` is the always-correct fallback answer.
 */
export interface MatchData {
  balls: BallRecord[];
  cfg: ScoreConfig;
  teams: { id: string; name: string; short: string }[];
  battingFirst: string;
}

export interface ToolResult {
  tool: string;
  /** Every number the answer may mention. The post-check compares against this. */
  facts: Record<string, unknown>;
  text: string;
  receipts: number[];
}

export const TOOL_NAMES = [
  'current_score', 'top_scorer', 'wickets_by', 'runs_in_over', 'strike_rate', 'economy', 'partnership', 'last_n_balls', 'boundary_count',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export type ToolArgs = { player?: string; over?: number; innings?: number; n?: number };

const MAX_RECEIPTS = 12;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const inningsOf = (d: MatchData, i?: number): number => {
  if (i === 1 || i === 2) return i;
  return d.balls.some((b) => b.innings === 2) ? 2 : 1;
};
const ballsOf = (d: MatchData, i: number) => d.balls.filter((b) => b.innings === i);
const teamOf = (d: MatchData, innings: number) => {
  const first = d.teams.find((t) => t.id === d.battingFirst) ?? d.teams[0];
  const second = d.teams.find((t) => t.id !== first.id) ?? d.teams[1];
  return innings === 1 ? first : second;
};

/** Find a player the match actually contains. Returns null when the name matches nobody. */
export function findPlayer(d: MatchData, q: string | undefined): string | null {
  if (!q) return null;
  const want = q.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  if (!want.length) return null;
  const all = new Set<string>();
  for (const b of d.balls) [b.batter, b.nonStriker, b.bowler].forEach((n) => all.add(n));
  const scored = [...all]
    .map((name) => ({ name, hits: want.filter((w) => name.toLowerCase().split(/\s+/).some((p) => p.startsWith(w))).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  if (!scored.length) return null;
  // Ambiguous single-token match (two players share a first name) => do not guess.
  if (scored.length > 1 && scored[0].hits === scored[1].hits) return null;
  return scored[0].name;
}

const empty = (tool: string): ToolResult => ({ tool, facts: {}, text: 'There are no balls in this match yet.', receipts: [] });

export function runTool(d: MatchData, tool: ToolName, args: ToolArgs): ToolResult {
  if (!d.balls.length) return empty(tool);
  switch (tool) {
    case 'current_score': {
      const i = inningsOf(d, args.innings);
      const bs = ballsOf(d, i);
      const first = i === 2 ? scoreboard(ballsOf(d, 1), d.cfg) : null;
      const sb = scoreboard(bs, { ...d.cfg, target: first ? first.runs + 1 : null });
      const team = teamOf(d, i).name;
      const facts: Record<string, unknown> = { team, innings: i, runs: sb.runs, wickets: sb.wkts, overs: sb.overs };
      let text = `${team} are ${sb.runs}/${sb.wkts} after ${sb.overs} overs.`;
      if (i === 2 && sb.target != null) {
        facts.target = sb.target;
        if (sb.complete) {
          text += sb.runs >= sb.target ? ` They chased down the target of ${sb.target}.` : ` They fell short of the target of ${sb.target}.`;
        } else {
          facts.runsNeeded = sb.runsNeeded;
          facts.ballsLeft = sb.ballsLeft;
          text += ` They need ${sb.runsNeeded} more from ${sb.ballsLeft} balls to reach ${sb.target}.`;
        }
      } else if (i === 1 && !sb.complete) text += ' The first innings is in progress.';
      return { tool, facts, text, receipts: bs.slice(-3).map((b) => b.seq) };
    }
    case 'top_scorer': {
      const i = args.innings ? args.innings : undefined;
      const innings = i ? [i] : [1, 2].filter((n) => ballsOf(d, n).length);
      let best: { name: string; runs: number; balls: number; inn: number } | null = null;
      for (const inn of innings) {
        for (const b of scorecard(ballsOf(d, inn), d.cfg).batting) if (!best || b.runs > best.runs) best = { name: b.name, runs: b.runs, balls: b.balls, inn };
      }
      if (!best) return empty(tool);
      const seqs = ballsOf(d, best.inn).filter((b) => b.batter === best!.name && b.extraType !== 'wide').map((b) => b.seq);
      return {
        tool,
        facts: { player: best.name, runs: best.runs, balls: best.balls },
        text: `${best.name} is the top scorer with ${best.runs} off ${best.balls} balls.`,
        receipts: seqs.slice(-MAX_RECEIPTS),
      };
    }
    case 'wickets_by': {
      const who = findPlayer(d, args.player);
      if (args.player && !who) return { tool, facts: { unknownPlayer: args.player }, text: `I couldn't find a player called "${args.player}" in this match.`, receipts: [] };
      const wk = d.balls.filter((b) => b.wicket && b.wicket.kind !== 'runout' && (!who || b.bowler === who));
      if (who) {
        return { tool, facts: { player: who, wickets: wk.length }, text: `${who} has taken ${plural(wk.length, 'wicket')}.`, receipts: wk.map((b) => b.seq).slice(-MAX_RECEIPTS) };
      }
      const tally = new Map<string, number>();
      for (const b of wk) tally.set(b.bowler, (tally.get(b.bowler) ?? 0) + 1);
      const top = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!top) return { tool, facts: { wickets: 0 }, text: 'No bowler has taken a wicket yet.', receipts: [] };
      return {
        tool,
        facts: { player: top[0], wickets: top[1] },
        text: `${top[0]} leads the bowlers with ${plural(top[1], 'wicket')}.`,
        receipts: wk.filter((b) => b.bowler === top[0]).map((b) => b.seq).slice(-MAX_RECEIPTS),
      };
    }
    case 'runs_in_over': {
      const i = inningsOf(d, args.innings);
      const over = (args.over ?? 1) - 1; // callers speak 1-based ("the 3rd over")
      const bs = ballsOf(d, i).filter((b) => b.over === over);
      if (over < 0 || !bs.length) return { tool, facts: { over: args.over ?? 1 }, text: `Over ${args.over ?? 1} has not been bowled yet in innings ${i}.`, receipts: [] };
      const runs = bs.reduce((n, b) => n + b.runsBat + b.extras, 0);
      const wk = bs.filter((b) => b.wicket).length;
      return {
        tool,
        facts: { over: over + 1, innings: i, runs, wickets: wk },
        text: `Over ${over + 1} of innings ${i} went for ${plural(runs, 'run')}${wk ? ` and ${plural(wk, 'wicket')} fell` : ''}.`,
        receipts: bs.map((b) => b.seq),
      };
    }
    case 'strike_rate': {
      const who = findPlayer(d, args.player);
      if (!who) return { tool, facts: { unknownPlayer: args.player ?? null }, text: `I couldn't find ${args.player ? `a player called "${args.player}"` : 'that player'} in this match.`, receipts: [] };
      for (const inn of [2, 1]) {
        const line = scorecard(ballsOf(d, inn), d.cfg).batting.find((b) => b.name === who);
        if (line && line.balls > 0) {
          const seqs = ballsOf(d, inn).filter((b) => b.batter === who).map((b) => b.seq);
          return { tool, facts: { player: who, runs: line.runs, balls: line.balls, strikeRate: line.strikeRate }, text: `${who} has ${line.runs} off ${line.balls} balls, a strike rate of ${line.strikeRate}.`, receipts: seqs.slice(-MAX_RECEIPTS) };
        }
      }
      return { tool, facts: { player: who }, text: `${who} has not faced a ball yet.`, receipts: [] };
    }
    case 'economy': {
      const who = findPlayer(d, args.player);
      if (!who) return { tool, facts: { unknownPlayer: args.player ?? null }, text: `I couldn't find ${args.player ? `a player called "${args.player}"` : 'that player'} in this match.`, receipts: [] };
      for (const inn of [2, 1]) {
        const line = scorecard(ballsOf(d, inn), d.cfg).bowling.find((b) => b.name === who);
        if (line && line.legalBalls > 0) {
          const seqs = ballsOf(d, inn).filter((b) => b.bowler === who).map((b) => b.seq);
          return { tool, facts: { player: who, overs: line.overs, runs: line.runs, wickets: line.wickets, economy: line.economy }, text: `${who} has bowled ${line.overs} overs for ${line.runs} runs and ${plural(line.wickets, 'wicket')}, an economy of ${line.economy}.`, receipts: seqs.slice(-MAX_RECEIPTS) };
        }
      }
      return { tool, facts: { player: who }, text: `${who} has not bowled yet.`, receipts: [] };
    }
    case 'partnership': {
      const i = inningsOf(d, args.innings);
      const p = scorecard(ballsOf(d, i), d.cfg).currentPartnership;
      if (!p) return { tool, facts: {}, text: 'There is no partnership at the moment.', receipts: [] };
      const [a, b] = p.batters;
      return { tool, facts: { batterA: a, batterB: b, runs: p.runs, balls: p.balls }, text: `${a} and ${b} have added ${p.runs} runs off ${p.balls} balls.`, receipts: ballsOf(d, i).slice(-3).map((x) => x.seq) };
    }
    case 'last_n_balls': {
      const n = Math.min(Math.max(Math.floor(args.n ?? 6), 1), 12);
      const bs = d.balls.slice(-n);
      const runs = bs.reduce((s, b) => s + b.runsBat + b.extras, 0);
      const wk = bs.filter((b) => b.wicket).length;
      return { tool, facts: { balls: bs.length, runs, wickets: wk }, text: `In the last ${plural(bs.length, 'ball')}, ${plural(runs, 'run')} came${wk ? ` and ${plural(wk, 'wicket')} fell` : ''}.`, receipts: bs.map((b) => b.seq) };
    }
    case 'boundary_count': {
      const i = args.innings ? args.innings : undefined;
      const bs = d.balls.filter((b) => (!i || b.innings === i) && !b.extraType);
      const fours = bs.filter((b) => b.runsBat === 4);
      const sixes = bs.filter((b) => b.runsBat === 6);
      return {
        tool,
        facts: { fours: fours.length, sixes: sixes.length },
        text: `${plural(fours.length, 'four')} and ${plural(sixes.length, 'six', 'sixes')} so far${i ? ` in innings ${i}` : ''}.`,
        receipts: [...fours, ...sixes].map((b) => b.seq).sort((a, b) => a - b).slice(-MAX_RECEIPTS),
      };
    }
  }
}
