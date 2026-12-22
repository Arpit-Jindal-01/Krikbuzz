import { hash } from '@node-rs/argon2';
import type { Db } from '../db/index.js';
import type { Config } from '../config.js';
import { MATCHES, TEAMS } from './data.js';

/** Returns true when team or player names changed since the last boot (existing rows are updated in place). */
export async function seedStatic(db: Db): Promise<boolean> {
  const fingerprint = async () => (await db.query<{ f: string | null }>(
    "SELECT (SELECT string_agg(name||short, ',' ORDER BY id) FROM teams) || (SELECT string_agg(name, ',' ORDER BY team_id, batting_order) FROM players) AS f",
  )).rows[0]?.f ?? '';
  const before = await fingerprint();
  const oldNames = new Map((await db.query<{ team_id: string; batting_order: number; name: string }>('SELECT team_id, batting_order, name FROM players')).rows.map((r) => [`${r.team_id}:${r.batting_order}`, r.name]));
  for (const t of TEAMS) {
    await db.query(
      `INSERT INTO teams (id,name,short,color,city) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, short=EXCLUDED.short, color=EXCLUDED.color, city=EXCLUDED.city`,
      [t.id, t.name, t.short, t.color, t.city],
    );
    for (const [i, [name, role, style]] of t.players.entries()) {
      await db.query(
        `INSERT INTO players (team_id,name,role,batting_order,bowling_style) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (team_id,batting_order) DO UPDATE SET name=EXCLUDED.name, role=EXCLUDED.role, bowling_style=EXCLUDED.bowling_style`,
        [t.id, name, role, i + 1, style ?? null],
      );
    }
  }
  for (const m of MATCHES) {
    await db.query(
      `INSERT INTO matches (id,team_a,team_b,status,title,venue,starts_at)
       VALUES ($1,$2,$3,$4,$5,$6, now() + ($7 || ' hours')::interval)
       ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, venue=EXCLUDED.venue`,
      [m.id, m.teamA, m.teamB, m.status, m.title, m.venue, String(m.startsInHours)],
    );
  }
  const changed = before !== '' && before !== (await fingerprint());
  if (changed) {
    // Players were renamed in place (same team and batting slot): carry the new names through stored balls,
    // commentary and summaries so the running demo match stays consistent. Longest old names first.
    const renames: [string, string][] = [];
    for (const t of TEAMS) for (const [i, [name]] of t.players.entries()) {
      const old = oldNames.get(`${t.id}:${i + 1}`);
      if (old && old !== name) renames.push([old, name]);
    }
    renames.sort((a, b) => b[0].length - a[0].length);
    for (const [o, n] of renames) {
      await db.query(
        `UPDATE balls SET batter = replace(batter,$1,$2), non_striker = replace(non_striker,$1,$2), bowler = replace(bowler,$1,$2),
           player_out = replace(player_out,$1,$2), wicket_fielder = replace(wicket_fielder,$1,$2),
           commentary = CASE WHEN commentary IS NULL THEN NULL ELSE replace(commentary::text,$1,$2)::jsonb END
         WHERE batter=$1 OR non_striker=$1 OR bowler=$1 OR player_out=$1 OR wicket_fielder=$1 OR commentary::text LIKE '%'||$1||'%'`,
        [o, n],
      );
      await db.query("UPDATE summaries SET highlights = replace(highlights::text,$1,$2)::jsonb WHERE highlights::text LIKE '%'||$1||'%'", [o, n]);
    }
    // Finished fixtures were generated with the old names: regenerate them (seedCompleted runs next).
    await db.query("DELETE FROM balls WHERE match_id IN (SELECT id FROM matches WHERE status='completed')");
    await db.query("UPDATE matches SET last_seq=0, cycle=0 WHERE status='completed'");
    await db.query("DELETE FROM summaries WHERE match_id IN (SELECT id FROM matches WHERE status='completed')");
  }
  return changed;
}

/** Create/refresh the admin account from env. Server-side only: signup can never create admins. */
export async function seedAdmin(db: Db, cfg: Pick<Config, 'adminEmail' | 'adminPassword'>): Promise<boolean> {
  if (!cfg.adminEmail || !cfg.adminPassword) return false;
  const password_hash = await hash(cfg.adminPassword);
  await db.query(
    `INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Admin',$2,'admin')
     ON CONFLICT (email) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash`,
    [cfg.adminEmail.trim().toLowerCase(), password_hash],
  );
  return true;
}

/** Public demo login shown on the sign-in screen so anyone can try predictions and chat. Fan role only, never admin. */
export const DEMO_EMAIL = 'demo@krikbuzz.live';
export const DEMO_PASSWORD = 'demo-fan-2026';
export async function seedDemoUser(db: Db): Promise<void> {
  await db.query(
    `INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Demo Fan',$2,'fan') ON CONFLICT (email) DO NOTHING`,
    [DEMO_EMAIL, await hash(DEMO_PASSWORD)],
  );
}
