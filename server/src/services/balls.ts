import { scoreboard, type BallRecord, type Scoreboard } from '@krik/shared';
import type { Db } from '../db/index.js';
import { rowToBall, type BallRow } from '../db/mappers.js';
import type { Bus } from '../realtime/bus.js';
import { matchChannel } from '../realtime/bus.js';
import { notFound } from '../errors.js';
import { lineBank } from '../ai/lineBank.js';
import { templateCommentary, type CommentaryValue } from '../ai/commentary.js';

export type NewBall = Omit<BallRecord, 'seq'>;

/** Wire shape of a ball (WS `ball` message and REST /balls items). SPEC §3. */
export interface WireBall {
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
  extraType: BallRecord['extraType'];
  wicket: BallRecord['wicket'];
  score: Scoreboard;
  commentary: CommentaryValue | null;
  ts: number;
}

export function toWireBall(r: BallRow & { score: Scoreboard }): WireBall {
  const b = rowToBall(r);
  const c = r.commentary as Partial<CommentaryValue> | null;
  return {
    type: 'ball',
    seq: b.seq,
    matchId: r.match_id,
    cycle: r.cycle,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    legal: b.legal,
    batter: b.batter,
    nonStriker: b.nonStriker,
    bowler: b.bowler,
    runsBat: b.runsBat,
    extras: b.extras,
    extraType: b.extraType,
    wicket: b.wicket,
    score: r.score,
    commentary: c?.en ? { en: c.en, hi: c.hi ?? c.en, hinglish: c.hinglish ?? c.en, source: c.source ?? 'template' } : null,
    ts: r.ts.getTime(),
  };
}

interface MatchCfg { maxOvers: number; maxWickets: number }

/**
 * Append one delivery. One transaction: lock the match row (serialises appenders, so seq is
 * gapless), insert with the next seq and a scoreboard snapshot. Publishes AFTER commit.
 */
export async function appendBall(
  db: Db,
  bus: Bus | null,
  matchId: string,
  ball: NewBall,
  commentaryOverride: CommentaryValue | null = null,
): Promise<WireBall> {
  const client = await db.connect();
  let wire: WireBall;
  try {
    await client.query('BEGIN');
    const { rows: m } = await client.query<{ last_seq: number; cycle: number; config: MatchCfg }>(
      'UPDATE matches SET last_seq = last_seq + 1 WHERE id=$1 RETURNING last_seq, cycle, config',
      [matchId],
    );
    if (!m[0]) throw notFound('Match not found', 'match_not_found');
    const { last_seq: seq, cycle, config } = m[0];

    const { rows: prior } = await client.query<BallRow>(
      'SELECT * FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 ORDER BY seq',
      [matchId, cycle, ball.innings],
    );
    let target: number | null = null;
    if (ball.innings === 2) {
      const { rows: first } = await client.query<BallRow>(
        'SELECT * FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=1 ORDER BY seq',
        [matchId, cycle],
      );
      target = scoreboard(first.map(rowToBall), config).runs + 1;
    }
    const score = scoreboard([...prior.map(rowToBall), { ...ball, seq }], {
      maxOvers: config.maxOvers,
      maxWickets: config.maxWickets,
      target,
    });
    const tsMs = Date.now();
    // Instant line in all three languages: AI-written from the bank, or our template if the bank has none.
    const facts = { ...ball, seq, score: { runs: score.runs, wkts: score.wkts } };
    const banked = lineBank.lineFor(facts);
    const commentary: CommentaryValue = commentaryOverride ?? (banked ? { ...banked, source: 'ai' } : { ...templateCommentary(facts), source: 'template' });
    await client.query(
      `INSERT INTO balls (match_id,seq,cycle,innings,over,ball_in_over,legal,batter,non_striker,bowler,
         runs_bat,extras,extra_type,wicket_kind,player_out,wicket_fielder,commentary,score,ts)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        matchId, seq, cycle, ball.innings, ball.over, ball.ballInOver, ball.legal, ball.batter,
        ball.nonStriker, ball.bowler, ball.runsBat, ball.extras, ball.extraType,
        ball.wicket?.kind ?? null, ball.wicket?.playerOut ?? null, ball.wicket?.fielder ?? null,
        commentary, score, new Date(tsMs),
      ],
    );
    await client.query('COMMIT');
    wire = {
      type: 'ball', seq, matchId, cycle, innings: ball.innings, over: ball.over,
      ballInOver: ball.ballInOver, legal: ball.legal, batter: ball.batter, nonStriker: ball.nonStriker,
      bowler: ball.bowler, runsBat: ball.runsBat, extras: ball.extras, extraType: ball.extraType,
      wicket: ball.wicket, score, commentary, ts: tsMs,
    };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (bus) await bus.publish(matchChannel(matchId), JSON.stringify(wire));
  return wire;
}

/** All balls with seq > since, ascending. */
export async function ballsSince(db: Db, matchId: string, since: number, limit = 1000): Promise<WireBall[]> {
  const { rows } = await db.query<BallRow & { score: Scoreboard }>(
    'SELECT * FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq LIMIT $3',
    [matchId, since, limit],
  );
  return rows.map(toWireBall);
}

export async function matchExists(db: Db, matchId: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT 1 FROM matches WHERE id=$1', [matchId]);
  return !!rowCount;
}
