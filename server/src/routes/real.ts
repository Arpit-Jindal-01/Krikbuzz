import type { FastifyInstance } from 'fastify';
import { HttpError, notFound } from '../errors.js';

export async function realRoutes(app: FastifyInstance) {
  // Public and read-only: guests can see real scores too.
  app.get('/api/real-matches', async () => {
    if (!app.realMatches.enabled) return { enabled: false, matches: [], updatedAt: null };
    const snap = await app.realMatches.get();
    return { enabled: true, matches: snap?.matches ?? [], updatedAt: snap?.fetchedAt ?? null };
  });

  app.get('/api/news', async () => app.news.get());

  app.get('/api/real-matches/schedule', async () => {
    if (!app.realMatches.enabled) return { enabled: false, matches: [], updatedAt: null };
    const snap = await app.realMatches.getSchedule();
    return { enabled: true, matches: snap?.matches ?? [], updatedAt: snap?.fetchedAt ?? null };
  });

  app.get<{ Params: { id: string } }>('/api/real-matches/:id/scorecard', async (req) => {
    if (!/^[A-Za-z0-9-]{2,64}$/.test(req.params.id)) throw notFound('Match not found');
    const r = await app.realMatches.scorecard(req.params.id);
    if (!r) throw new HttpError(503, 'scorecard_unavailable', 'The full scorecard is not available right now');
    return { match: r.match, innings: r.card.innings, updatedAt: r.card.fetchedAt };
  });
}
