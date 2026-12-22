import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { resolveUser } from '../auth/guard.js';
import { badRequest, notFound } from '../errors.js';
import { matchExists } from '../services/balls.js';
import { activeFans, publicProfile, supporters, topFans, topicCounts } from '../services/fanzone.js';

export async function fanzoneRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/api/matches/:id/fanzone', async (req) => {
    if (!(await matchExists(app.db, req.params.id))) throw notFound('Match not found', 'match_not_found');
    const user = await resolveUser(app, req);
    const [topics, top, active, teams] = await Promise.all([
      topicCounts(app.db, req.params.id), topFans(app.db, req.params.id), activeFans(app.db, req.params.id), supporters(app.db, req.params.id),
    ]);
    let favTeam: string | null = null;
    if (user) favTeam = (await app.db.query<{ fav_team: string | null }>('SELECT fav_team FROM users WHERE id=$1', [user.id])).rows[0]?.fav_team ?? null;
    return { topics, topFans: top, active, supporters: teams, me: user ? { favTeam } : null };
  });

  app.put('/api/me/team', { preHandler: app.authenticate }, async (req) => {
    const parsed = z.object({ teamId: z.string().min(1).max(20).nullable() }).safeParse(req.body);
    if (!parsed.success) throw badRequest('Body must be {teamId: string | null}', 'validation_error');
    if (parsed.data.teamId) {
      const { rowCount } = await app.db.query('SELECT 1 FROM teams WHERE id=$1', [parsed.data.teamId]);
      if (!rowCount) throw badRequest('Unknown team', 'unknown_team');
    }
    await app.db.query('UPDATE users SET fav_team=$2 WHERE id=$1', [req.user!.id, parsed.data.teamId]);
    return { favTeam: parsed.data.teamId };
  });

  app.get<{ Params: { id: string } }>('/api/users/:id/public', async (req) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('Fan not found', 'user_not_found');
    const p = await publicProfile(app.db, req.params.id);
    if (!p) throw notFound('Fan not found', 'user_not_found');
    return p;
  });
}
