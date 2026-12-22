import type { FastifyInstance } from 'fastify';
import { HttpError, notFound } from '../errors.js';

import { PlayerPhotoService } from '../services/playerPhotos.js';
import { SlidingWindow } from '../services/limiter.js';

export async function realRoutes(app: FastifyInstance) {
  const photoLimit = new SlidingWindow(90, 60_000);
  setInterval(() => photoLimit.sweep(), 60_000).unref();
  // A real, openly licensed photo of the named cricketer, or null (the app then shows initials).
  app.get<{ Querystring: { name?: string } }>('/api/players/photo', async (req, reply) => {
    const name = (req.query.name ?? '').trim();
    if (!PlayerPhotoService.valid(name)) throw new HttpError(400, 'bad_name', 'Invalid player name');
    if (photoLimit.hit(req.ip)) throw new HttpError(429, 'rate_limited', 'Slow down');
    reply.header('cache-control', 'public, max-age=86400');
    return { photo: await app.playerPhotos.get(name) };
  });

  // Public and read-only: guests can see real scores too.
  app.get('/api/real-matches', async () => {
    if (!app.realMatches.enabled) return { enabled: false, matches: [], updatedAt: null };
    const snap = await app.realMatches.get();
    return { enabled: true, matches: snap?.matches ?? [], updatedAt: snap?.fetchedAt ?? null };
  });

  // Batch form for screens that list many players: names separated by "|" (max 30). One player, one record, everywhere.
  app.get<{ Querystring: { names?: string } }>('/api/players/photos', async (req, reply) => {
    const names = [...new Set((req.query.names ?? '').split('|').map((n) => n.trim()).filter(Boolean))].slice(0, 30);
    if (!names.length || names.some((n) => !PlayerPhotoService.valid(n))) throw new HttpError(400, 'bad_name', 'Invalid player names');
    if (photoLimit.hit(req.ip)) throw new HttpError(429, 'rate_limited', 'Slow down');
    reply.header('cache-control', 'public, max-age=3600');
    const entries = await Promise.all(names.map(async (n) => [n, await app.playerPhotos.get(n)] as const));
    return { photos: Object.fromEntries(entries) };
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
