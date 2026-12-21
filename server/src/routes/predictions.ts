import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BUCKETS } from '@krik/shared';
import { resolveUser } from '../auth/guard.js';
import { badRequest, notFound } from '../errors.js';
import { matchExists } from '../services/balls.js';
import { crowd, leaderboard, myPredictions, submitPrediction } from '../services/predictions.js';

const body = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(0).max(99),
  bucket: z.enum(BUCKETS as unknown as [string, ...string[]]),
});

export async function predictionRoutes(app: FastifyInstance) {
  const need = async (id: string) => {
    if (!(await matchExists(app.db, id))) throw notFound('Match not found', 'match_not_found');
  };

  app.post<{ Params: { id: string } }>('/api/matches/:id/predictions', { preHandler: app.authenticate }, async (req, reply) => {
    await need(req.params.id);
    const parsed = body.safeParse(req.body);
    if (!parsed.success) throw badRequest('Body must be {innings: 1|2, over: number, bucket: "0-5"|"6-10"|"11+"}', 'validation_error');
    const p = await submitPrediction(app.db, app.engines.get(req.params.id), req.params.id, req.user!.id, {
      ...parsed.data,
      bucket: parsed.data.bucket as (typeof BUCKETS)[number],
    });
    return reply.status(201).send({ prediction: p });
  });

  app.get<{ Params: { id: string } }>('/api/matches/:id/predictions/me', { preHandler: app.authenticate }, async (req) => {
    await need(req.params.id);
    const predictions = await myPredictions(app.db, req.params.id, req.user!.id);
    const scored = predictions.filter((p) => p.points != null);
    return {
      predictions,
      totals: {
        points: scored.reduce((n, p) => n + (p.points ?? 0), 0),
        scored: scored.length,
        exact: scored.filter((p) => p.points === 10).length,
      },
    };
  });

  app.get<{ Params: { id: string } }>('/api/matches/:id/leaderboard', async (req) => {
    await need(req.params.id);
    const all = await leaderboard(app.db, req.params.id);
    const user = await resolveUser(app, req);
    return { top: all.slice(0, 20), me: user ? (all.find((r) => r.userId === user.id) ?? null) : null, total: all.length };
  });

  app.get<{ Params: { id: string } }>('/api/matches/:id/crowd', async (req) => {
    await need(req.params.id);
    return crowd(app.db, app.engines.get(req.params.id), req.params.id);
  });
}
