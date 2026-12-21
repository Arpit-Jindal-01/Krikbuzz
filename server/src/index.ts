import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate, type Db } from './db/index.js';
import { createAi } from './ai/providers.js';
import { makeUpgrader } from './services/commentaryUpgrade.js';
import { Hub } from './realtime/hub.js';
import { MemoryBus } from './realtime/bus.js';
import { seedCompleted } from './seed/completed.js';
import { seedAdmin, seedStatic } from './seed/index.js';
import { scoreFinished } from './services/predictions.js';
import { MatchEngine } from './sim/engine.js';
import { attachWs } from './ws.js';

const config = loadConfig();
const engines = new Map<string, MatchEngine>();
let db: Db | undefined;
let hub: Hub | undefined;
let bus: MemoryBus | undefined;
const ai = createAi(config);
console.log(`[ai] ${ai.enabled ? 'providers: ' + ai.providers.join(' > ') : 'disabled (AI_PROVIDER=none or no key): template commentary only'}`);

if (config.databaseUrl) {
  db = createPool(config.databaseUrl);
  const applied = await migrate(db);
  if (applied.length) console.log('[db] applied migrations:', applied.join(', '));
  await seedStatic(db);
  if (await seedAdmin(db, config)) console.log('[seed] admin account ready');
  else console.warn('[seed] ADMIN_EMAIL/ADMIN_PASSWORD not set: no admin account');
  const done = await seedCompleted(db);
  if (done.length) console.log('[seed] generated finished matches:', done.join(', '));

  // Keep the demo's history bounded (replay only ever needs recent balls).
  await db.query("DELETE FROM balls WHERE match_id='demo' AND ts < now() - interval '2 days'");

  const mem = (bus = new MemoryBus());
  hub = new Hub(db, mem);
  await hub.watchAll();
  hub.start();

  const upgrade = makeUpgrader({ db, bus: mem, ai, viewers: (id) => hub!.viewers(id) });
  const demo = new MatchEngine({ db, bus: mem, matchId: 'demo',
    ballMs: Number(process.env.SIM_BALL_MS ?? 2500),
    onBall: (b) => {
      upgrade(b);
      return scoreFinished(db!, mem, 'demo', b.cycle).then(() => undefined);
    },
  });
  engines.set('demo', demo);
  await demo.start();
  console.log('[sim] demo match is live');
} else {
  console.warn('[db] DATABASE_URL not set: API runs without a database (health only)');
}

const app = await buildApp({ db, config, engines, ai, bus: bus ?? null, logger: true });
if (hub) attachWs(app.server, hub);
await app.listen({ port: config.port, host: '0.0.0.0' });

const shutdown = async () => {
  for (const e of engines.values()) e.stop();
  await hub?.close();
  await app.close();
  await db?.end();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
