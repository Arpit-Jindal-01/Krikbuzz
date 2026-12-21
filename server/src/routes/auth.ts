import { myStats } from '../services/stats.js';
import { hash, verify } from '@node-rs/argon2';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { signToken, toAuthUser } from '../auth/guard.js';
import { badRequest, conflict, unauthorized } from '../errors.js';

const email = z.string().trim().toLowerCase().email().max(254);
const signupBody = z.object({
  email,
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  name: z.string().trim().min(1, 'Name is required').max(50),
});
const loginBody = z.object({ email, password: z.string().min(1).max(200) });
const patchBody = z.object({ name: z.string().trim().min(1).max(50) });

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw badRequest(`${issue.path.join('.') || 'body'}: ${issue.message}`, 'validation_error');
  }
  return r.data;
}

export async function authRoutes(app: FastifyInstance) {
  // Unknown body keys (e.g. "role") are stripped by zod: signup can only ever create a fan.
  app.post('/api/auth/signup', async (req, reply) => {
    const body = parse(signupBody, req.body);
    const password_hash = await hash(body.password);
    try {
      const { rows } = await app.db.query(
        `INSERT INTO users (email,name,password_hash,role) VALUES ($1,$2,$3,'fan')
         RETURNING id,email,name,role,created_at`,
        [body.email, body.name, password_hash],
      );
      const user = toAuthUser(rows[0]);
      return reply.status(201).send({ token: signToken(user.id, app.config.jwtSecret), user });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw conflict('Email already registered', 'email_taken');
      throw e;
    }
  });

  app.post('/api/auth/login', async (req) => {
    const body = parse(loginBody, req.body);
    const { rows } = await app.db.query(
      'SELECT id,email,name,role,created_at,password_hash FROM users WHERE email=$1',
      [body.email],
    );
    const row = rows[0];
    const ok = row ? await verify(row.password_hash, body.password).catch(() => false) : false;
    if (!ok) throw unauthorized('Invalid email or password', 'invalid_credentials');
    const user = toAuthUser(row);
    return { token: signToken(user.id, app.config.jwtSecret), user };
  });

  app.get('/api/me/stats', { preHandler: app.authenticate }, async (req) => ({ stats: await myStats(app.db, req.user!.id) }));

  app.get('/api/me', { preHandler: app.authenticate }, async (req) => ({ user: req.user }));

  app.patch('/api/me', { preHandler: app.authenticate }, async (req) => {
    const body = parse(patchBody, req.body);
    const { rows } = await app.db.query(
      'UPDATE users SET name=$1 WHERE id=$2 RETURNING id,email,name,role,created_at',
      [body.name, req.user!.id],
    );
    return { user: toAuthUser(rows[0]) };
  });
}
