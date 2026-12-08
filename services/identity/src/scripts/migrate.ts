import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';

const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
try {
  const applied = await migrate(db, console.log);
  if (!applied.length) console.log('Không có migration mới.');
} finally {
  await db.end();
}
