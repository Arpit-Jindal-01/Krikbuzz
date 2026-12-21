import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { badRequest, HttpError, notFound } from '../errors.js';

const body = z.union([
  z.object({ action: z.enum(['start', 'pause', 'reset']) }),
  z.object({ balls: z.number().int().min(1).max(100) }),
  z.object({ force: z.literal('wicket') }),
]);

export async function simulateRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string } }>(
    '/api/matches/:id/simulate',
    { preHandler: app.requireAdmin },
    async (req) => {
      const parsed = body.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest(
          'Body must be {action: "start"|"pause"|"reset"}, {balls: 1-100} or {force: "wicket"}',
          'validation_error',
        );
      }
      if (app.isLeader && !app.isLeader()) {
        throw new HttpError(409, 'not_leader', 'Another instance is driving the simulator; retry the request');
      }
      const engine = app.engines.get(req.params.id);
      if (!engine) throw notFound('No simulator for this match', 'no_simulator');
      const b = parsed.data;
      let emitted: number | undefined;
      if ('action' in b) {
        if (b.action === 'start') {
          if (engine.status === 'paused') engine.resume();
          else await engine.start();
        } else if (b.action === 'pause') engine.pause();
        else await engine.reset();
      } else if ('balls' in b) {
        emitted = (await engine.skip(b.balls)).length;
      } else {
        engine.forceWicket();
      }
      return { ok: true, engine: engine.info(), ...(emitted != null ? { emitted } : {}) };
    },
  );
}
