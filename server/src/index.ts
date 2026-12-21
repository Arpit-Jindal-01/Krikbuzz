import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate } from './db/index.js';
import { seedAdmin, seedStatic } from './seed/index.js';
import { attachWs } from './ws.js';

const config = loadConfig();
let db;
if (config.databaseUrl) {
  db = createPool(config.databaseUrl);
  const applied = await migrate(db);
  if (applied.length) console.log('[db] applied migrations:', applied.join(', '));
  await seedStatic(db);
  if (await seedAdmin(db, config)) console.log('[seed] admin account ready');
  else console.warn('[seed] ADMIN_EMAIL/ADMIN_PASSWORD not set: no admin account');
} else {
  console.warn('[db] DATABASE_URL not set: API runs without a database (health only)');
}

const app = await buildApp({ db, config, logger: true });
attachWs(app.server);
await app.listen({ port: config.port, host: '0.0.0.0' });
