import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { registerGuards } from './auth/guard.js';
import { loadConfig, type Config } from './config.js';
import type { Db } from './db/index.js';
import { HttpError } from './errors.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';
import { predictionRoutes } from './routes/predictions.js';
import { simulateRoutes } from './routes/simulate.js';
import type { MatchEngine } from './sim/engine.js';

export interface AppOptions {
  db?: Db;
  config?: Config;
  engines?: Map<string, MatchEngine>;
  webDist?: string;
  logger?: boolean;
}

export async function buildApp(opts: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false });
  app.decorate('config', opts.config ?? loadConfig({ JWT_SECRET: 'dev-only-secret' }));

  app.setErrorHandler((err: { statusCode?: number; message: string; code?: string }, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.status).send({ error: err.message, code: err.code });
    }
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) req.log.error(err);
    reply.status(status).send({
      error: status === 500 ? 'Internal server error' : err.message,
      code: status === 500 ? 'internal' : 'bad_request',
    });
  });

  app.get('/api/health', async () => ({ status: 'ok' }));

  if (opts.db) {
    app.decorate('db', opts.db);
    app.decorate('engines', opts.engines ?? new Map());
    registerGuards(app);
    await app.register(authRoutes);
    await app.register(matchRoutes);
    await app.register(predictionRoutes);
    await app.register(simulateRoutes);
  } else {
    // No database configured: keep the process (and /api/health) up, fail API calls clearly.
    app.addHook('onRequest', async (req) => {
      if (req.url.startsWith('/api/') && !req.url.startsWith('/api/health')) {
        throw new HttpError(503, 'db_unavailable', 'Database not configured');
      }
    });
  }

  const webDist = opts.webDist ?? process.env.WEB_DIST ?? path.resolve(process.cwd(), 'web/dist');
  if (fs.existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api')) return reply.sendFile('index.html');
      return reply.status(404).send({ error: 'Not found', code: 'not_found' });
    });
  } else {
    app.setNotFoundHandler((_req, reply) =>
      reply.status(404).send({ error: 'Not found', code: 'not_found' }),
    );
  }

  return app;
}
