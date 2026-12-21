import type { FastifyInstance } from 'fastify';
import { badRequest, notFound } from '../errors.js';
import { ask } from '../services/ask.js';
import { SlidingWindow } from '../services/limiter.js';

export async function askRoutes(app: FastifyInstance) {
  const limiter = new SlidingWindow(8, 60_000);
  const sweep = setInterval(() => limiter.sweep(), 60_000).unref();
  app.addHook('onClose', async () => clearInterval(sweep));

  app.post<{ Params: { id: string } }>('/api/matches/:id/ask', { preHandler: app.authenticate }, async (req, reply) => {
    const body = req.body as { question?: unknown; context?: { player?: unknown } } | undefined;
    const q = body?.question;
    const ctxPlayer = typeof body?.context?.player === 'string' ? body.context.player.slice(0, 60) : undefined;
    if (typeof q !== 'string' || !q.trim()) throw badRequest('question is required', 'validation_error');
    if (q.length > 300) throw badRequest('Questions are limited to 300 characters', 'question_too_long');
    const wait = limiter.hit(req.user!.id);
    if (wait > 0) {
      return reply.status(429).header('retry-after', String(Math.ceil(wait / 1000))).send({ error: 'You are asking a lot of questions. Try again in a moment.', code: 'rate_limited', retryAfterMs: wait });
    }
    const a = await ask(app.db, app.ai, req.params.id, q.trim(), { player: ctxPlayer });
    if (!a) throw notFound('Match not found', 'match_not_found');
    return a;
  });
}
