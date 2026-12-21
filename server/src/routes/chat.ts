import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest, notFound } from '../errors.js';
import { matchExists } from '../services/balls.js';
import { REACTION_KINDS, RateLimited, listChat, postChat } from '../services/chat.js';
import { SlidingWindow } from '../services/limiter.js';

const react = z.object({ kind: z.enum(REACTION_KINDS), n: z.number().int().min(1).max(20).default(1) });

export async function chatRoutes(app: FastifyInstance) {
  const need = async (id: string) => {
    if (!(await matchExists(app.db, id))) throw notFound('Match not found', 'match_not_found');
  };
  const reactLimiter = new SlidingWindow(10, 5_000);
  const sweep = setInterval(() => { app.chatLimiter.sweep(); reactLimiter.sweep(); }, 60_000).unref();
  app.addHook('onClose', async () => clearInterval(sweep));

  app.post<{ Params: { id: string } }>('/api/matches/:id/chat', { preHandler: app.authenticate }, async (req, reply) => {
    await need(req.params.id);
    const text = (req.body as { text?: unknown } | undefined)?.text;
    try {
      const message = await postChat(
        { db: app.db, bus: app.bus, ai: app.ai, limiter: app.chatLimiter },
        req.params.id,
        { id: req.user!.id, name: req.user!.name },
        text,
      );
      return reply.status(201).send({ message });
    } catch (e) {
      if (e instanceof RateLimited) {
        return reply
          .status(429)
          .header('retry-after', String(Math.ceil(e.retryAfterMs / 1000)))
          .send({ error: e.message, code: e.code, retryAfterMs: e.retryAfterMs });
      }
      throw e;
    }
  });

  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string } }>('/api/matches/:id/chat', async (req) => {
    await need(req.params.id);
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    const limit = req.query.limit === undefined ? undefined : Number(req.query.limit);
    if ((before !== undefined && !Number.isInteger(before)) || (limit !== undefined && !Number.isInteger(limit))) {
      throw badRequest('before and limit must be integers', 'validation_error');
    }
    return { messages: await listChat(app.db, req.params.id, { before, limit }) };
  });

  app.post<{ Params: { id: string } }>('/api/matches/:id/react', { preHandler: app.authenticate }, async (req, reply) => {
    await need(req.params.id);
    const parsed = react.safeParse(req.body);
    if (!parsed.success) throw badRequest('Body must be {kind: "fire"|"bolt"|"wow", n?: 1-20}', 'validation_error');
    if (reactLimiter.hit(req.user!.id) > 0) return reply.status(429).send({ error: 'Slow down', code: 'rate_limited' });
    app.reactions.add(req.params.id, parsed.data.kind, parsed.data.n);
    return reply.status(202).send({ ok: true });
  });
}
