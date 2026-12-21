import { howOut, scoreboard, scorecard, type BallRecord, type ScoreConfig } from '@krik/shared';

/**
 * Deterministic answers. The LLM never computes anything: it only picks one of these tools and,
 * optionally, rewords the `facts` it returns. `text` is the always-correct fallback answer.
 */
export interface MatchData {
  balls: BallRecord[];
  cfg: ScoreConfig;
  teams: { id: string; name: string; short: string }[];
  battingFirst: string;
  /** Everyone in both squads, so a player who has not batted or bowled yet is still recognised. */
  players?: string[];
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
  'batters_now', 'bowler_now', 'last_wicket', 'player_summary', 'extras',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export type ToolArgs = { player?: string; over?: number; innings?: number; n?: number; team?: string };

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

const lev = (a: string, b: string): number => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};

/** Does a word the user typed refer to this name part? Prefix, or a small typo / spelling variant. */
const sameWord = (w: string, part: string) => {
  if (part.startsWith(w) && w.length >= 3) return true;
  if (w.length < 4) return false;
  const max = w.length >= 8 ? 2 : 1;
  return lev(w, part) <= max || lev(w, part.slice(0, w.length)) <= max;
};

/** Find a player the match actually contains (squads included). Returns null when the name matches nobody or is ambiguous. */
export function findPlayer(d: MatchData, q: string | undefined): string | null {
  if (!q) return null;
  const want = q.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  if (!want.length) return null;
  const all = new Set<string>(d.players ?? []);
  for (const b of d.balls) [b.batter, b.nonStriker, b.bowler].forEach((n) => all.add(n));
  const scored = [...all]
    .map((name) => ({ name, hits: want.filter((w) => name.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).some((p) => p && sameWord(w, p))).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  if (!scored.length) return null;
  // Ambiguous single-token match (two players share a name part) => do not guess.
  if (scored.length > 1 && scored[0].hits === scored[1].hits) return null;
  return scored[0].name;
}

/** Team named in a question (full name, short code or a common nickname). */
export function findTeam(d: MatchData, q: string): string | null {
  const s = ` ${q.toLowerCase().replace(/[^a-z\s]/g, ' ')} `;
  const alias: Record<string, string[]> = { IND: ['indian', 'india', 'team india', 'men in blue'], AUS: ['aussies', 'aussie', 'australian', 'australia'], ENG: ['english', 'england'], NZL: ['kiwis', 'kiwi', 'black caps', 'new zealand'] };
  for (const t of d.teams) {
    const names = [t.name.toLowerCase(), t.short.toLowerCase(), ...(alias[t.short] ?? [])];
    if (names.some((n) => s.includes(` ${n} `))) return t.name;
  }
  return null;
}

const empty = (tool: string): ToolResult => ({ tool, facts: {}, text: 'There are no balls in this match yet.', receipts: [] });

export function runTool(d: MatchData, tool: ToolName, args: ToolArgs): ToolResult {
  if (!d.balls.length) return empty(tool);
  switch (tool) {
    case 'current_score': {
      const byTeam = args.team ? [1, 2].find((n) => teamOf(d, n).name === args.team && ballsOf(d, n).length) : undefined;
      const i = byTeam ?? inningsOf(d, args.innings);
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
    case 'batters_now': {
      const i = d.balls[d.balls.length - 1].innings;
      const bs = ballsOf(d, i);
      const last = bs[bs.length - 1];
      const card = scorecard(bs, d.cfg);
      if (scoreboard(bs, d.cfg).complete) return { tool, facts: {}, text: `Innings ${i} is over, so nobody is batting right now.`, receipts: [last.seq] };
      const names = [last.batter, last.nonStriker].filter((n) => !card.batting.find((b) => b.name === n)?.out);
      const lines = names.map((n) => card.batting.find((b) => b.name === n)).filter((x): x is NonNullable<typeof x> => !!x);
      if (!lines.length) return { tool, facts: {}, text: 'A new batter is walking in.', receipts: [last.seq] };
      return {
        tool,
        facts: { batters: lines.map((l) => ({ name: l.name, runs: l.runs, balls: l.balls })), team: teamOf(d, i).name },
        text: `${teamOf(d, i).name} batters at the crease: ${lines.map((l) => `${l.name} ${l.runs} off ${l.balls}`).join(' and ')}.`,
        receipts: bs.slice(-3).map((b) => b.seq),
      };
    }
    case 'bowler_now': {
      const last = d.balls[d.balls.length - 1];
      const line = scorecard(ballsOf(d, last.innings), d.cfg).bowling.find((b) => b.name === last.bowler);
      if (!line) return empty(tool);
      return {
        tool,
        facts: { player: line.name, overs: line.overs, runs: line.runs, wickets: line.wickets },
        text: `${line.name} is bowling: ${line.overs} overs, ${line.runs} runs, ${plural(line.wickets, 'wicket')}.`,
        receipts: ballsOf(d, last.innings).filter((b) => b.bowler === line.name).map((b) => b.seq).slice(-MAX_RECEIPTS),
      };
    }
    case 'last_wicket': {
      const who = args.player ? findPlayer(d, args.player) : null;
      if (args.player && !who) return { tool, facts: { unknownPlayer: args.player }, text: `I couldn't find a player called "${args.player}" in this match.`, receipts: [] };
      const wk = [...d.balls].reverse().find((b) => b.wicket && (!who || b.wicket.playerOut === who));
      if (!wk) return { tool, facts: who ? { player: who } : {}, text: who ? `${who} has not been dismissed.` : 'No wicket has fallen yet.', receipts: [] };
      const upTo = ballsOf(d, wk.innings).filter((b) => b.seq <= wk.seq);
      const sb = scoreboard(upTo, d.cfg);
      return {
        tool,
        facts: { player: wk.wicket!.playerOut, how: howOut(wk.wicket!, wk.bowler), runs: sb.runs, wickets: sb.wkts, overs: sb.overs },
        text: `${wk.wicket!.playerOut} was out, ${howOut(wk.wicket!, wk.bowler)}, with the score at ${sb.runs}/${sb.wkts} after ${sb.overs} overs.`,
        receipts: [wk.seq],
      };
    }
    case 'player_summary': {
      const who = findPlayer(d, args.player);
      if (!who) return { tool, facts: { unknownPlayer: args.player ?? null }, text: `I couldn't find ${args.player ? `a player called "${args.player}"` : 'that player'} in this match.`, receipts: [] };
      const parts: string[] = [];
      const facts: Record<string, unknown> = { player: who };
      const receipts: number[] = [];
      for (const inn of [1, 2]) {
        const card = scorecard(ballsOf(d, inn), d.cfg);
        const bat = card.batting.find((b) => b.name === who && b.balls > 0);
        if (bat) {
          parts.push(`batted ${bat.runs} off ${bat.balls} (${plural(bat.fours, 'four')}, ${plural(bat.sixes, 'six', 'sixes')}, strike rate ${bat.strikeRate})${bat.out ? ', out' : ', not out'}`);
          Object.assign(facts, { runs: bat.runs, balls: bat.balls, fours: bat.fours, sixes: bat.sixes, strikeRate: bat.strikeRate });
          receipts.push(...ballsOf(d, inn).filter((b) => b.batter === who).map((b) => b.seq));
        }
        const bowl = card.bowling.find((b) => b.name === who && b.legalBalls > 0);
        if (bowl) {
          parts.push(`bowled ${bowl.overs} overs for ${bowl.runs} runs and ${plural(bowl.wickets, 'wicket')} (economy ${bowl.economy})`);
          Object.assign(facts, { overs: bowl.overs, runsConceded: bowl.runs, wickets: bowl.wickets, economy: bowl.economy });
          receipts.push(...ballsOf(d, inn).filter((b) => b.bowler === who).map((b) => b.seq));
        }
      }
      if (!parts.length) return { tool, facts: { player: who }, text: `${who} has not batted or bowled yet.`, receipts: [] };
      return { tool, facts, text: `${who} has ${parts.join(' and ')}.`, receipts: [...new Set(receipts)].slice(-MAX_RECEIPTS) };
    }
    case 'extras': {
      const i = args.innings ?? d.balls[d.balls.length - 1].innings;
      const bs = ballsOf(d, i);
      const e = scorecard(bs, d.cfg).extras;
      return {
        tool,
        facts: { innings: i, total: e.total, wides: e.wides, noBalls: e.noBalls, byes: e.byes, legByes: e.legByes },
        text: `Extras in innings ${i}: ${e.total} (${e.wides} wides, ${e.noBalls} no-balls, ${e.byes} byes, ${e.legByes} leg-byes).`,
        receipts: bs.filter((b) => b.extras > 0).map((b) => b.seq).slice(-MAX_RECEIPTS),
      };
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
