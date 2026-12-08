import { migrate as runMigrations, type Db } from '@nextshop/platform/db';

export { createDb, withTransaction, type Db, type Queryable } from '@nextshop/platform/db';

const MIGRATIONS_DIR = new URL('../../migrations/', import.meta.url);
// Khóa advisory để nhiều instance khởi động cùng lúc không chạy migration chồng nhau.
const MIGRATION_LOCK_ID = 7_412_001;

/** Áp các file migrations/NNNN_*.sql chưa chạy, theo thứ tự tên file. */
export const migrate = (db: Db, log?: (message: string) => void) =>
  runMigrations(db, { dir: MIGRATIONS_DIR, lockId: MIGRATION_LOCK_ID, log });
