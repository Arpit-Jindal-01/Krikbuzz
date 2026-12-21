import crypto from 'node:crypto';
import pg from 'pg';
import { createPool, migrate, type Db } from '../db/index.js';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/krikbuzz_test';

/** Fresh isolated schema per call. Returns pool bound to it + cleanup. */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const schema = `t_${crypto.randomBytes(5).toString('hex')}`;
  const admin = new pg.Client({ connectionString: TEST_DB_URL });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = createPool(TEST_DB_URL, schema);
  await migrate(db);
  return {
    db,
    close: async () => {
      await db.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}
