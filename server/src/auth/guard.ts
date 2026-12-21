import jwt from 'jsonwebtoken';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { forbidden, unauthorized } from '../errors.js';
import type { AuthUser } from '../types.js';

export function signToken(userId: string, secret: string): string {
  return jwt.sign({ sub: userId }, secret, { algorithm: 'HS256', expiresIn: '7d' });
}

export function verifyToken(token: string, secret: string): string | null {
  try {
    const p = jwt.verify(token, secret, { algorithms: ['HS256'] });
    return typeof p === 'object' && typeof p.sub === 'string' ? p.sub : null;
  } catch {
    return null;
  }
}

export const toAuthUser = (r: {
  id: string; email: string; name: string; role: 'fan' | 'admin'; created_at: Date;
}): AuthUser => ({ id: r.id, email: r.email, name: r.name, role: r.role, createdAt: r.created_at.toISOString() });

/** Resolve the bearer token to a user (role always read from the DB, never trusted from the token). */
export async function resolveUser(app: FastifyInstance, req: FastifyRequest): Promise<AuthUser | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  const id = verifyToken(h.slice(7).trim(), app.config.jwtSecret);
  if (!id) return null;
  const { rows } = await app.db.query('SELECT id,email,name,role,created_at FROM users WHERE id=$1', [id]);
  return rows[0] ? toAuthUser(rows[0]) : null;
}

export function registerGuards(app: FastifyInstance): void {
  app.decorate('authenticate', async (req: FastifyRequest) => {
    const user = await resolveUser(app, req);
    if (!user) throw unauthorized();
    req.user = user;
  });
  app.decorate('requireAdmin', async (req: FastifyRequest) => {
    await app.authenticate(req);
    if (req.user?.role !== 'admin') throw forbidden('Admin only');
  });
}
