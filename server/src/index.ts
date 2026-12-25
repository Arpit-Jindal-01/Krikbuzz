import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate, type Db } from './db/index.js';
import { AiClient } from './ai/client.js';
import { lineBank } from './ai/lineBank.js';
import { createAi } from './ai/providers.js';
import { makeUpgrader } from './services/commentaryUpgrade.js';
import { Hub } from './realtime/hub.js';
import { MemoryBus, type Bus } from './realtime/bus.js';
import { Leader, RedisBus } from './realtime/redisBus.js';
import { seedCompleted } from './seed/completed.js';
import { seedAdmin, seedDemoUser, seedStatic } from './seed/index.js';
import { scoreFinished } from './services/predictions.js';
import { PushService } from './services/push.js';
import { RealMatchService } from './services/realMatches.js';
import { generateSummary } from './services/summary.js';
import { MatchEngine } from './sim/engine.js';
import { attachWs } from './ws.js';

const config = loadConfig();
const engines = new Map<string, MatchEngine>();
let db: Db | undefined;
let hub: Hub | undefined;
let bus: Bus | undefined;
let leader: Leader | undefined;
let pushSvc: PushService | undefined;
const ai = createAi(config);
console.log(`[ai] ${ai.enabled ? 'providers: ' + ai.providers.join(' > ') : 'disabled (AI_PROVIDER=none or no key): template commentary only'}`);

if (config.databaseUrl) {
  db = createPool(config.databaseUrl);
  const applied = await migrate(db);
  if (applied.length) console.log('[db] applied migrations:', applied.join(', '));
  const renamed = await seedStatic(db);
  if (await seedAdmin(db, config)) console.log('[seed] admin account ready');
  else console.warn('[seed] ADMIN_EMAIL/ADMIN_PASSWORD not set: no admin account');
  await seedDemoUser(db);
  const done = await seedCompleted(db);
  if (done.length) console.log('[seed] generated finished matches:', done.join(', '));

  // Keep the demo's history bounded (replay only ever needs recent balls).
  await db.query("DELETE FROM balls WHERE match_id='demo' AND ts < now() - interval '2 days'");

  // One instance: in-memory bus. Several instances: Redis pub/sub, and a lock so exactly one drives the simulator.
  const redisBus = config.redisUrl ? new RedisBus(config.redisUrl) : null;
  if (redisBus) {
    await redisBus.ready();
    console.log('[bus] redis pub/sub (multi-instance mode)');
  }
  const mem: Bus = (bus = redisBus ?? new MemoryBus());
  hub = new Hub(db, mem);
  await hub.watchAll();
  hub.start();

  const push = (pushSvc = new PushService(db, config.vapid));
  console.log(`[push] ${push.enabled ? 'web push enabled' : 'disabled (set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY)'}`);
  const upgrade = makeUpgrader({ db, bus: mem, ai, viewers: (id) => hub!.recentViewers(id) });
  await lineBank.load(db);
  lineBank.start(db, ai);
  const demo = new MatchEngine({ db, bus: mem, matchId: 'demo',
    ballMs: Number(process.env.SIM_BALL_MS ?? 2500),
    onBall: (b) => {
      upgrade(b);
      void push.notifyWicket(b);
      if (b.score.complete) void generateSummary(db!, hub!.recentViewers('demo') ? ai : new AiClient([]), mem, 'demo', b.cycle, b.innings).catch((e) => console.error('[summary]', e.message));
      return scoreFinished(db!, mem, 'demo', b.cycle).then(() => undefined);
    },
  });
  engines.set('demo', demo);
  if (redisBus) {
    leader = new Leader(redisBus.client(), 'krikbuzz:sim-leader', {
      onElected: async () => { await demo.start(); console.log('[sim] this instance is the simulator leader'); },
      onDemoted: () => { demo.stop(); console.warn('[sim] lost the leader lock: simulator stopped on this instance'); },
    });
    leader.start();
  } else {
    await demo.start();
    console.log('[sim] demo match is live');
    // New squads: start a fresh innings so the live scorecard never mixes old and new names.
    if (renamed) { await demo.reset(); console.log('[sim] squads changed: demo restarted on a new cycle'); }
  }
} else {
  console.warn('[db] DATABASE_URL not set: API runs without a database (health only)');
}

const realSvc = new RealMatchService(db ?? null, config.cricketApiKey);
realSvc.start(() => (leader ? leader.isLeader : true));
const app = await buildApp({ db, config, engines, ai, push: pushSvc, realMatches: realSvc, bus: bus ?? null, isLeader: leader ? () => leader!.isLeader : undefined, logger: true });
if (hub) attachWs(app.server, hub);
await app.listen({ port: config.port, host: '0.0.0.0' });
// Warm the photo cache for every squad player so the first visitor already sees photos (background, gentle).
void db?.query<{ name: string }>('SELECT DISTINCT name FROM players').then((r) => app.playerPhotos.prewarm(r.rows.map((x) => x.name))).catch(() => undefined);

const shutdown = async () => {
  realSvc.stop();
  lineBank.stop();
  for (const e of engines.values()) e.stop();
  await leader?.stop();
  await hub?.close();
  await app.close();
  await bus?.close?.();
  await db?.end();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
