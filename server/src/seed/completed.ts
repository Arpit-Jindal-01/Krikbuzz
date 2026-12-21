import type { Db } from '../db/index.js';
import { MatchEngine } from '../sim/engine.js';
import { mulberry32 } from '../sim/model.js';

/** Generate real ball data for finished fixtures by running the engine headless (once). */
export async function seedCompleted(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM matches WHERE status='completed' AND last_seq=0 ORDER BY id",
  );
  const done: string[] = [];
  for (const [i, m] of rows.entries()) {
    const engine = new MatchEngine({ db, bus: null, matchId: m.id, ballMs: 0, rng: mulberry32(1000 + i) });
    await engine.runCycleToEnd();
    done.push(m.id);
  }
  return done;
}
