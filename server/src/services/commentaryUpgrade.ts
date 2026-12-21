import type { AiClient } from '../ai/client.js';
import { upgradeCommentary, worthUpgrading, type BallFacts } from '../ai/commentary.js';
import type { Db } from '../db/index.js';
import { matchChannel, type Bus } from '../realtime/bus.js';
import type { WireBall } from './balls.js';

export function factsOf(b: WireBall): BallFacts {
  return { ...b, score: { runs: b.score.runs, wkts: b.score.wkts } };
}

export interface UpgraderDeps {
  db: Db;
  bus: Bus;
  ai: AiClient;
  viewers: (matchId: string) => number;
}

/**
 * Fire-and-forget AI upgrade of one ball's commentary. Never awaited by the feed:
 * the ball is already stored, published and replayable with its template line.
 * Skipped when nobody is watching, when AI is off, or when the ball is not worth the budget.
 */
export function makeUpgrader(d: UpgraderDeps) {
  const inflight = new Set<number>();
  return (b: WireBall): void => {
    if (!d.ai.enabled || d.viewers(b.matchId) < 1 || !worthUpgrading(factsOf(b)) || inflight.size >= 4) return;
    inflight.add(b.seq);
    void (async () => {
      try {
        const lines = await upgradeCommentary(d.ai, factsOf(b));
        if (!lines) return;
        await d.db.query(
          `UPDATE balls SET commentary = $3::jsonb WHERE match_id=$1 AND seq=$2`,
          [b.matchId, b.seq, JSON.stringify({ ...lines, source: 'ai' })],
        );
        await d.bus.publish(matchChannel(b.matchId), JSON.stringify({ type: 'commentary', matchId: b.matchId, seq: b.seq, ...lines, source: 'ai' }));
      } catch (e) {
        console.error('[commentary] upgrade failed', (e as Error).message);
      } finally {
        inflight.delete(b.seq);
      }
    })();
  };
}
