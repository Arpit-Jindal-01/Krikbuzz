import type { AiClient } from './ai/client.js';
import type { Bus } from './realtime/bus.js';
import type { SlidingWindow } from './services/limiter.js';
import type { ReactionAggregator } from './services/chat.js';
import 'fastify';
import type { Db } from './db/index.js';
import type { Config } from './config.js';
import type { MatchEngine } from './sim/engine.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
    engines: Map<string, MatchEngine>;
    /** Set when several instances share Redis: only the leader drives the simulator. Null when single-instance. */
    push: import('./services/push.js').PushService;
    realMatches: import('./services/realMatches.js').RealMatchService;
    news: import('./services/news.js').NewsService;
    playerPhotos: import('./services/playerPhotos.js').PlayerPhotoService;
    isLeader: (() => boolean) | null;
    ai: AiClient;
    bus: Bus | null;
    chatLimiter: SlidingWindow;
    reactions: ReactionAggregator;
    authenticate: (req: FastifyRequest) => Promise<void>;
    requireAdmin: (req: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    user?: AuthUser;
  }
}
