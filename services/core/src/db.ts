import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// BIGINT (tiền VND, COUNT) trả về number thay vì chuỗi; mọi giá trị đều nhỏ hơn Number.MAX_SAFE_INTEGER.
pg.types.setTypeParser(pg.types.builtins.INT8, value => Number(value));

export type Db = pg.Pool;
export type Queryable = pg.Pool | pg.PoolClient;

export function createDb(databaseUrl: string): Db {
  return new pg.Pool({ connectionString: databaseUrl, max: 10 });
}

/** Chạy `run` trong một transaction; tự ROLLBACK khi lỗi. */
export async function withTransaction<T>(db: Db, run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
// Khóa advisory để nhiều instance khởi động cùng lúc không chạy migration chồng nhau.
const MIGRATION_LOCK_ID = 7_412_001;

/**
 * Áp các file migrations/NNNN_*.sql chưa chạy, theo thứ tự tên file.
 * Mỗi file chạy trong một transaction riêng. Không sửa file đã áp; muốn đổi thì thêm file mới.
 */
export async function migrate(db: Db, log: (message: string) => void = () => {}): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const client = await db.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM public.schema_migrations');
    const done = new Set(rows.map(row => row.name));
    for (const name of files) {
      if (done.has(name)) continue;
      const sql = await readFile(new URL(name, MIGRATIONS_DIR), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${name} lỗi: ${(error as Error).message}`, { cause: error });
      }
      applied.push(name);
      log(`Đã áp migration ${name}`);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]).catch(() => {});
    client.release();
  }
  return applied;
}
