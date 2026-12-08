import { loadConfig } from '../config.ts';
import { createDb, migrate } from '../data/db.ts';

const db = createDb(loadConfig().databaseUrl);
try {
  const applied = await migrate(db, console.log);
  console.log(applied.length ? `Xong, đã áp ${applied.length} migration.` : 'Không có migration mới.');
} finally {
  await db.end();
}
