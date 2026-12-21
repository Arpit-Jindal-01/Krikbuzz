import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { Db } from '../db/index.js';
import { seedStatic } from '../seed/index.js';
import { achievementsOf, bestStreak } from '../services/stats.js';
import { createTestDb } from '../test/helpers.js';

let app: FastifyInstance;
let db: Db;
let close: () => Promise<void>;
const users: Record<string, { token: string; id: string }> = {};
const stats = async (who: string) => (await app.inject({ method: 'GET', url: '/api/me/stats', headers: { authorization: `Bearer ${users[who].token}` } })).json().stats;

async function addPreds(who: string, pts: (number | null)[], from = 0) {
  let over = from;
  for (const p of pts) {
    await db.query(
      `INSERT INTO predictions (match_id,user_id,cycle,innings,over,bucket,points) VALUES ('demo',$1,1,1,$2,'6-10',$3)`,
      [users[who].id, over++, p],
    );
  }
}

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  close = t.close;
  await seedStatic(db);
  app = await buildApp({ db, config: loadConfig({ JWT_SECRET: 's' }), webDist: '/nonexistent' });
  for (const n of ['new', 'ace', 'mid', 'low']) {
    const r = (await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { email: `${n}@s.test`, password: 'password123', name: n } })).json();
    users[n] = { token: r.token, id: r.user.id };
  }
  await addPreds('ace', [10, 10, 3, 10, 0, 10]); // 43
  await addPreds('mid', [3, 0, 3, null]); // 6, one pending
  await addPreds('low', [0, 0]); // 0
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('streak and achievements (pure)', () => {
  it('bestStreak counts consecutive scoring overs', () => {
    expect(bestStreak([])).toBe(0);
    expect(bestStreak([10, 3, 0, 10, 10, 10, 10, 0])).toBe(4);
    expect(bestStreak([0, 0])).toBe(0);
  });
  it('achievementsOf unlocks by simple rules', () => {
    const none = achievementsOf({ predictions: 0, scored: 0, exact: 0, rank: null, bestStreak: 0, points: 0 }, 0);
    expect(none.every((a) => !a.unlocked)).toBe(true);
    const all = achievementsOf({ predictions: 12, scored: 12, exact: 2, rank: 3, bestStreak: 3, points: 40 }, 2);
    expect(all.every((a) => a.unlocked)).toBe(true);
  });
});

describe('GET /api/me/stats', () => {
  it('requires auth', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/me/stats' })).statusCode).toBe(401);
  });

  it('a brand-new fan has zeros, no rank, locked achievements', async () => {
    const s = await stats('new');
    expect(s).toMatchObject({ points: 0, rank: null, scored: 0, accuracy: 0, matches: 0, history: [] });
    expect(s.achievements.length).toBeGreaterThanOrEqual(6);
    expect(s.achievements.every((a: { unlocked: boolean }) => !a.unlocked)).toBe(true);
  });

  it('computes points, accuracy, rank and streak', async () => {
    const ace = await stats('ace');
    expect(ace).toMatchObject({ points: 43, rank: 1, fans: 3, scored: 6, exact: 4, adjacent: 1, accuracy: 83, bestStreak: 4, matches: 1 });
    const mid = await stats('mid');
    expect(mid).toMatchObject({ points: 6, rank: 2, scored: 3, predictions: 4, accuracy: 67 });
    expect((await stats('low')).rank).toBe(3);
  });

  it('unlocks achievements from real data', async () => {
    const ids = (s: { achievements: { id: string; unlocked: boolean }[] }) => s.achievements.filter((a) => a.unlocked).map((a) => a.id);
    expect(ids(await stats('ace'))).toEqual(expect.arrayContaining(['first_call', 'on_the_board', 'bullseye', 'hot_streak', 'top_five']));
    expect(ids(await stats('low'))).toEqual(['first_call']);
  });

  it('history is newest first, scored only, capped at 10', async () => {
    const h = (await stats('ace')).history;
    expect(h).toHaveLength(6);
    expect(h[0].over).toBe(5);
    await addPreds('mid', Array(14).fill(3), 10);
    expect((await stats('mid')).history).toHaveLength(10);
  });

  it('chat unlocks Chatterbox', async () => {
    await db.query("INSERT INTO chat_messages (match_id,user_id,text) VALUES ('demo',$1,'hi')", [users.new.id]);
    expect((await stats('new')).achievements.find((a: { id: string }) => a.id === 'chatterbox').unlocked).toBe(true);
  });
});
