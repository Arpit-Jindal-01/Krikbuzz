import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest, notFound } from '../errors.js';
import { matchExists } from '../services/balls.js';
import { MSG_REACTIONS, REACTION_KINDS, RateLimited, listChat, listReplies, postChat, toggleReaction } from '../services/chat.js';
import { SlidingWindow } from '../services/limiter.js';
import { topicsFor } from '../services/fanzone.js';
import { resolveUser } from '../auth/guard.js';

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
        (req.body as { replyTo?: unknown } | undefined)?.replyTo,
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

  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string; topic?: string } }>('/api/matches/:id/chat', async (req) => {
    await need(req.params.id);
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    const limit = req.query.limit === undefined ? undefined : Number(req.query.limit);
    if ((before !== undefined && !Number.isInteger(before)) || (limit !== undefined && !Number.isInteger(limit))) {
      throw badRequest('before and limit must be integers', 'validation_error');
    }
    let topic: string | undefined;
    if (req.query.topic) {
      topic = (await topicsFor(app.db, req.params.id)).find((t) => t.id === req.query.topic)?.pattern;
      if (!topic) throw badRequest('Unknown topic', 'unknown_topic');
    }
    const viewer = (await resolveUser(app, req))?.id ?? null;
    return { messages: await listChat(app.db, req.params.id, { before, limit, topic, viewer }) };
  });

  app.get<{ Params: { id: string; mid: string } }>('/api/matches/:id/chat/:mid/replies', async (req) => {
    await need(req.params.id);
    const mid = Number(req.params.mid);
    if (!Number.isInteger(mid)) throw badRequest('Invalid message id', 'validation_error');
    const viewer = (await resolveUser(app, req))?.id ?? null;
    return { messages: await listReplies(app.db, req.params.id, mid, viewer) };
  });

  app.post<{ Params: { id: string; mid: string } }>('/api/matches/:id/chat/:mid/reactions', { preHandler: app.authenticate }, async (req, reply) => {
    await need(req.params.id);
    const parsed = z.object({ kind: z.enum(MSG_REACTIONS) }).safeParse(req.body);
    const mid = Number(req.params.mid);
    if (!parsed.success || !Number.isInteger(mid)) throw badRequest('Body must be {kind: "like"|"fire"|"wow"}', 'validation_error');
    if (reactLimiter.hit(req.user!.id) > 0) return reply.status(429).send({ error: 'Slow down', code: 'rate_limited' });
    return toggleReaction({ db: app.db, bus: app.bus }, req.params.id, req.user!.id, mid, parsed.data.kind);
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
