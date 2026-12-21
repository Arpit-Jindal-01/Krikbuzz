import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest, HttpError } from '../errors.js';

const sub = z.object({
  endpoint: z.string().url().max(2000).refine((u) => u.startsWith('https://'), 'endpoint must be https'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});
const unsub = z.object({ endpoint: z.string().url().max(2000) });

export async function pushRoutes(app: FastifyInstance) {
  // Public: the browser needs the key before it can create a subscription.
  app.get('/api/push/key', async () => ({ enabled: app.push.enabled, publicKey: app.push.publicKey }));

  app.post('/api/push/subscribe', { preHandler: app.authenticate }, async (req, reply) => {
    if (!app.push.enabled) throw new HttpError(503, 'push_disabled', 'Push notifications are not configured on this server');
    const r = sub.safeParse(req.body);
    if (!r.success) throw badRequest(r.error.issues[0].message, 'validation_error');
    await app.push.subscribe(req.user!.id, r.data);
    return reply.status(201).send({ ok: true });
  });

  app.post('/api/push/unsubscribe', { preHandler: app.authenticate }, async (req) => {
    const r = unsub.safeParse(req.body);
    if (!r.success) throw badRequest('endpoint required', 'validation_error');
    await app.push.unsubscribe(req.user!.id, r.data.endpoint);
    return { ok: true };
  });
}
