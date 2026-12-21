import { hash } from '@node-rs/argon2';
import type { Db } from '../db/index.js';
import type { Config } from '../config.js';
import { MATCHES, TEAMS } from './data.js';

export async function seedStatic(db: Db): Promise<void> {
  for (const t of TEAMS) {
    await db.query(
      'INSERT INTO teams (id,name,short,color,city) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',
      [t.id, t.name, t.short, t.color, t.city],
    );
    for (const [i, [name, role, style]] of t.players.entries()) {
      await db.query(
        `INSERT INTO players (team_id,name,role,batting_order,bowling_style) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (team_id,batting_order) DO NOTHING`,
        [t.id, name, role, i + 1, style ?? null],
      );
    }
  }
  for (const m of MATCHES) {
    await db.query(
      `INSERT INTO matches (id,team_a,team_b,status,title,venue,starts_at)
       VALUES ($1,$2,$3,$4,$5,$6, now() + ($7 || ' hours')::interval) ON CONFLICT (id) DO NOTHING`,
      [m.id, m.teamA, m.teamB, m.status, m.title, m.venue, String(m.startsInHours)],
    );
  }
}

/** Create/refresh the admin account from env. Server-side only: signup can never create admins. */
export async function seedAdmin(db: Db, cfg: Pick<Config, 'adminEmail' | 'adminPassword'>): Promise<boolean> {
  if (!cfg.adminEmail || !cfg.adminPassword) return false;
  const password_hash = await hash(cfg.adminPassword);
  await db.query(
    `INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Admin',$2,'admin')
     ON CONFLICT (email) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash`,
    [cfg.adminEmail, password_hash],
  );
  return true;
}
