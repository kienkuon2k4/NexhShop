import { migrate as runMigrations, type Db } from '@nextshop/platform/db';

const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);
// Mỗi service một khóa advisory riêng cho migration.
const MIGRATION_LOCK_ID = 7_412_501;

export const migrate = (db: Db, log?: (message: string) => void) =>
  runMigrations(db, { dir: MIGRATIONS_DIR, lockId: MIGRATION_LOCK_ID, log });
