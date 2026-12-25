import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { registerGuards } from './auth/guard.js';
import { loadConfig, type Config } from './config.js';
import type { Db } from './db/index.js';
import { HttpError } from './errors.js';
import { AiClient } from './ai/client.js';
import { KINDS, lineBank } from './ai/lineBank.js';
import type { Bus } from './realtime/bus.js';
import { ReactionAggregator } from './services/chat.js';
import { SlidingWindow } from './services/limiter.js';
import { askRoutes } from './routes/ask.js';
import { chatRoutes } from './routes/chat.js';
import { fanzoneRoutes } from './routes/fanzone.js';
import { pushRoutes } from './routes/push.js';
import { realRoutes } from './routes/real.js';
import { playerRoutes } from './routes/players.js';
import { RealMatchService } from './services/realMatches.js';
import { NewsService } from './services/news.js';
import { PlayerPhotoService } from './services/playerPhotos.js';
import { PushService } from './services/push.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';
import { predictionRoutes } from './routes/predictions.js';
import { simulateRoutes } from './routes/simulate.js';
import type { MatchEngine } from './sim/engine.js';

export interface AppOptions {
  db?: Db;
  config?: Config;
  engines?: Map<string, MatchEngine>;
  ai?: AiClient;
  bus?: Bus | null;
  isLeader?: () => boolean;
  push?: PushService;
  realMatches?: RealMatchService;
  news?: NewsService;
  playerPhotos?: PlayerPhotoService;
  /** Override for tests: chat sliding window. Default 5 messages / 10s per user. */
  chatLimiter?: SlidingWindow;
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
    app.decorate('isLeader', opts.isLeader ?? null);
    app.decorate('push', opts.push ?? new PushService(opts.db, (opts.config ?? loadConfig({ JWT_SECRET: 'x' })).vapid));
    app.decorate('realMatches', opts.realMatches ?? new RealMatchService(opts.db, undefined));
    app.decorate('news', opts.news ?? new NewsService());
    app.decorate('playerPhotos', opts.playerPhotos ?? new PlayerPhotoService(opts.db));
    app.decorate('ai', opts.ai ?? new AiClient([]));
    app.decorate('bus', opts.bus ?? null);
    app.decorate('chatLimiter', opts.chatLimiter ?? new SlidingWindow(5, 10_000));
    const reactions = new ReactionAggregator(opts.bus ?? null);
    reactions.start();
    app.decorate('reactions', reactions);
    app.addHook('onClose', async () => reactions.stop());
    registerGuards(app);
    await app.register(authRoutes);
    await app.register(matchRoutes);
    await app.register(predictionRoutes);
    await app.register(chatRoutes);
    await app.register(fanzoneRoutes);
    await app.register(pushRoutes);
    await app.register(realRoutes);
    await app.register(playerRoutes);
    await app.register(askRoutes);
    await app.register(simulateRoutes);
    // Is the LLM really answering, or are we on templates? Counts and error kind only.
    app.get('/api/ai/status', async () => ({ ...app.ai.status(), lineBank: { kinds: `${lineBank.covered()}/${KINDS.length}`, lines: lineBank.size(), missing: lineBank.missing(), rejected: lineBank.rejected } }));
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
    await app.register(fastifyStatic, { root: webDist, dotfiles: 'allow' }); // dotfiles: /.well-known/assetlinks.json for the Android app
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
