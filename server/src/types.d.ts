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
    authenticate: (req: FastifyRequest) => Promise<void>;
    requireAdmin: (req: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    user?: AuthUser;
  }
}
