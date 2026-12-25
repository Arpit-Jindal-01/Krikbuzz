import { scorecard, scoreboard, type BallRecord } from '@krik/shared';
import type { AiClient } from '../ai/client.js';
import type { Db } from '../db/index.js';
import { rowToBall, type BallRow } from '../db/mappers.js';
import { matchChannel, type Bus } from '../realtime/bus.js';
import { namesGrounded, numbersGrounded } from './ask.js';

export interface Highlight {
  kind: 'batting' | 'bowling' | 'turning_point';
  /** Always-correct template sentence. */
  text: string;
  /** Every number and name the sentence may use. */
  facts: Record<string, unknown>;
  receipts: number[];
}

export interface InningsSummary {
  cycle: number;
  innings: number;
  headline: string;
  highlights: (Omit<Highlight, 'facts'> & { source: 'ai' | 'template' })[];
}

const MAX_RECEIPTS = 10;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const take = (seqs: number[]) => seqs.slice(0, MAX_RECEIPTS);

/** Deterministic: the three highlights and the headline come from the balls, never from a model. */
export function computeHighlights(
  balls: readonly BallRecord[],
  teamName: string,
  opts: { maxOvers: number; maxWickets: number },
): { headline: string; highlights: Highlight[] } {
  const sb = scoreboard(balls, opts);
  const sc = scorecard(balls, opts);

  let headline = `${teamName} finished on ${sb.runs}/${sb.wkts} in ${sb.overs} overs (run rate ${sb.rr.toFixed(2)}).`;
  if (sb.target != null) {
    headline = sb.runs >= sb.target
      ? `${teamName} chased down ${sb.target} with ${plural(sb.ballsLeft ?? 0, 'ball')} to spare, finishing on ${sb.runs}/${sb.wkts}.`
      : `${teamName} fell ${sb.target - sb.runs} runs short of ${sb.target}, finishing on ${sb.runs}/${sb.wkts}.`;
  }

  const out: Highlight[] = [];

  const bat = [...sc.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  if (bat && bat.balls > 0) {
    const bd = bat.fours + bat.sixes;
    out.push({
      kind: 'batting',
      text: `${bat.name} top-scored with ${bat.runs} off ${plural(bat.balls, 'ball')}${bd ? ` (${plural(bat.fours, 'four')}, ${plural(bat.sixes, 'six', 'sixes')})` : ''}.`,
      facts: { batter: bat.name, runs: bat.runs, balls: bat.balls, fours: bat.fours, sixes: bat.sixes, strikeRate: bat.strikeRate },
      receipts: take(balls.filter((b) => b.batter === bat.name).map((b) => b.seq)),
    });
  }

  const bowlers = sc.bowling.filter((b) => b.legalBalls > 0);
  const bowl = [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  if (bowl) {
    const took = bowl.wickets > 0;
    const pick = took ? bowl : [...bowlers].filter((b) => b.legalBalls >= 12).sort((a, b) => a.economy - b.economy)[0] ?? bowl;
    out.push({
      kind: 'bowling',
      text: pick.wickets > 0
        ? `${pick.name} took ${pick.wickets} for ${pick.runs} in ${pick.overs} overs.`
        : `${pick.name} was the tightest: ${pick.runs} runs in ${pick.overs} overs.`,
      facts: { bowler: pick.name, wickets: pick.wickets, runs: pick.runs, overs: pick.overs, economy: pick.economy },
      receipts: take(balls.filter((b) => b.bowler === pick.name && (pick.wickets > 0 ? b.wicket : true)).map((b) => b.seq)),
    });
  }

  // Turning point: a collapse (2+ wickets in an over) beats the biggest over.
  const byOver = new Map<number, { runs: number; wkts: number; bd: number; seqs: number[] }>();
  for (const b of balls) {
    const o = byOver.get(b.over) ?? { runs: 0, wkts: 0, bd: 0, seqs: [] };
    o.runs += b.runsBat + b.extras;
    if (b.wicket) o.wkts++;
    if (b.runsBat === 4 || b.runsBat === 6) o.bd++;
    o.seqs.push(b.seq);
    byOver.set(b.over, o);
  }
  const overs = [...byOver.entries()];
  const collapse = overs.filter(([, o]) => o.wkts >= 2).sort((a, b) => b[1].wkts - a[1].wkts || a[1].runs - b[1].runs)[0];
  const big = [...overs].sort((a, b) => b[1].runs - a[1].runs)[0];
  if (collapse) {
    const [ov, o] = collapse;
    out.push({
      kind: 'turning_point',
      text: `Over ${ov + 1} turned it: ${plural(o.wkts, 'wicket')} fell for ${plural(o.runs, 'run')}.`,
      facts: { over: ov + 1, wickets: o.wkts, runs: o.runs },
      receipts: take(o.seqs),
    });
  } else if (big) {
    const [ov, o] = big;
    out.push({
      kind: 'turning_point',
      text: `Over ${ov + 1} was the big one: ${plural(o.runs, 'run')}${o.bd ? ` with ${plural(o.bd, 'boundary', 'boundaries')}` : ''}.`,
      facts: { over: ov + 1, runs: o.runs, boundaries: o.bd },
      receipts: take(o.seqs),
    });
  }
  return { headline, highlights: out };
}

const SYSTEM = `You write one short, lively sentence per cricket highlight using ONLY the JSON "facts" of that highlight.
Never add a number, name, statistic, comparison or prediction that is not in the facts. Plain text, no emojis.
Reply with JSON: {"lines": {"<id>": "<sentence>"}} with one entry per id given.`;

/** Rewrites the template sentences. Each line must pass the same grounding checks as Ask or it keeps its template. */
export async function phraseHighlights(ai: AiClient, hs: Highlight[], known: string[]): Promise<(string | null)[]> {
  if (!ai.enabled || !hs.length) return hs.map(() => null);
  const input = hs.map((h, i) => ({ id: `h${i}`, facts: h.facts, draft: h.text }));
  const lines = await ai.json<Record<string, unknown>>(
    { system: SYSTEM, user: JSON.stringify({ highlights: input }), maxTokens: 300, temperature: 0.4 },
    (v) => (v && typeof v === 'object' && (v as { lines?: unknown }).lines && typeof (v as { lines: unknown }).lines === 'object' ? ((v as { lines: Record<string, unknown> }).lines) : null),
    { priority: 'low', timeoutMs: 4000, budget: 'summary' },
  );
  return hs.map((h, i) => {
    const t = lines?.[`h${i}`];
    if (typeof t !== 'string') return null;
    const s = t.trim();
    if (!s || s.length > 220) return null;
    return numbersGrounded(s, h.facts) && namesGrounded(s, h.facts, known) ? s : null;
  });
}

/** Builds and stores the summary of a finished innings (idempotent) and tells connected clients. */
export async function generateSummary(
  db: Db, ai: AiClient, bus: Bus | null, matchId: string, cycle: number, innings: number,
): Promise<InningsSummary | null> {
  const existing = await db.query('SELECT 1 FROM summaries WHERE match_id=$1 AND cycle=$2 AND innings=$3', [matchId, cycle, innings]);
  if (existing.rowCount) return null;
  const { rows: m } = await db.query<{ team_a: string; team_b: string; config: { maxOvers: number; maxWickets: number; battingFirst?: string } }>(
    'SELECT team_a, team_b, config FROM matches WHERE id=$1', [matchId]);
  if (!m[0]) return null;
  const { rows } = await db.query<BallRow>('SELECT * FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 ORDER BY seq', [matchId, cycle, innings]);
  if (!rows.length) return null;
  const balls = rows.map(rowToBall);
  const first = m[0].config.battingFirst ?? m[0].team_a;
  const teamId = innings === 1 ? first : first === m[0].team_a ? m[0].team_b : m[0].team_a;
  const { rows: t } = await db.query<{ name: string }>('SELECT name FROM teams WHERE id=$1', [teamId]);
  const { rows: all } = await db.query<BallRow>('SELECT batter, non_striker, bowler FROM balls WHERE match_id=$1 AND cycle=$2', [matchId, cycle]);
  const known = [...new Set(all.flatMap((r) => [r.batter, r.non_striker, r.bowler]))];

  const { headline, highlights } = computeHighlights(balls, t[0]?.name ?? teamId, { maxOvers: m[0].config.maxOvers, maxWickets: m[0].config.maxWickets });
  const phrased = await phraseHighlights(ai, highlights, known);
  const summary: InningsSummary = {
    cycle, innings, headline,
    highlights: highlights.map(({ facts: _f, ...h }, i) => ({ ...h, text: phrased[i] ?? h.text, source: phrased[i] ? 'ai' : 'template' })),
  };
  const ins = await db.query(
    'INSERT INTO summaries (match_id, cycle, innings, highlights) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',
    [matchId, cycle, innings, JSON.stringify({ headline: summary.headline, highlights: summary.highlights })],
  );
  if (!ins.rowCount) return null;
  await bus?.publish(matchChannel(matchId), JSON.stringify({ type: 'summary', matchId, cycle, innings }));
  return summary;
}

export async function loadSummaries(db: Db, matchId: string): Promise<InningsSummary[]> {
  const { rows } = await db.query<{ cycle: number; innings: number; highlights: { headline: string; highlights: InningsSummary['highlights'] } }>(
    `SELECT cycle, innings, highlights FROM summaries
      WHERE match_id=$1 AND cycle = (SELECT max(cycle) FROM summaries WHERE match_id=$1)
      ORDER BY innings`, [matchId]);
  return rows.map((r) => ({ cycle: r.cycle, innings: r.innings, headline: r.highlights.headline, highlights: r.highlights.highlights }));
}
