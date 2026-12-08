import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// BIGINT (tiền VND, COUNT) trả về number thay vì chuỗi; mọi giá trị đều nhỏ hơn Number.MAX_SAFE_INTEGER.
pg.types.setTypeParser(pg.types.builtins.INT8, value => Number(value));

export type Db = pg.Pool;
export type Queryable = pg.Pool | pg.PoolClient;
export type TxClient = pg.PoolClient;

export function createDb(databaseUrl: string, log: (error: Error) => void = defaultPoolErrorLog): Db {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5000 });
  // Kết nối đang rảnh bị đóng (Postgres khởi động lại, mất mạng): pool tự bỏ kết nối đó và mở kết nối mới lần sau.
  // Không có listener thì Node coi là lỗi không ai bắt và dừng cả tiến trình.
  pool.on('error', log);
  return pool;
}

const defaultPoolErrorLog = (error: Error) => console.warn('Postgres: mất một kết nối rảnh:', error.message);

/**
 * Mượn một kết nối. Khi đang mượn, pool không nghe lỗi của kết nối nữa: nếu Postgres cắt kết nối
 * lúc nó đang chờ giữa hai câu lệnh thì lỗi phải có người nghe, không thì tiến trình dừng.
 * Câu lệnh tiếp theo trên kết nối đó sẽ báo lỗi như bình thường.
 */
async function checkout(db: Db): Promise<{ client: pg.PoolClient; done: (broken?: boolean) => void }> {
  const client = await db.connect();
  let lost = false;
  const onError = (error: Error) => {
    lost = true;
    console.warn('Postgres: mất kết nối đang dùng:', error.message);
  };
  client.on('error', onError);
  return {
    client,
    done: broken => {
      client.removeListener('error', onError);
      client.release(broken || lost);
    },
  };
}

/** Chạy `run` trong một transaction; tự ROLLBACK khi lỗi. */
export async function withTransaction<T>(db: Db, run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const { client, done } = await checkout(db);
  let broken = false;
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // Mất kết nối giữa chừng thì ROLLBACK cũng lỗi: giữ lỗi gốc và bỏ kết nối hỏng khỏi pool.
    await client.query('ROLLBACK').catch(() => { broken = true; });
    throw error;
  } finally {
    done(broken);
  }
}

/**
 * Tạo database nếu chưa có (dev, test: mỗi service một database trên cùng Postgres).
 * Production tạo sẵn database và cấp quyền, không dựa vào hàm này.
 */
export async function ensureDatabase(url: string) {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replaceAll('"', '')}"`);
  } catch (error) {
    // Hai tiến trình cùng tạo một lúc: bên chậm hơn gặp lỗi trùng tên, database vẫn đã có.
    if ((error as { code?: string }).code !== '42P04' && (error as { code?: string }).code !== '23505') throw error;
  } finally {
    await client.end();
  }
}

/**
 * Áp các file NNNN_*.sql chưa chạy trong `dir`, theo thứ tự tên file.
 * Mỗi file chạy trong một transaction riêng. Không sửa file đã áp; muốn đổi thì thêm file mới.
 * Khóa advisory để nhiều instance khởi động cùng lúc không chạy migration chồng nhau.
 * Lưu checksum (sha256) của file đã áp: file đã áp bị sửa thì báo lỗi, không chạy tiếp (database và mã nguồn
 * không còn khớp nhau). Bản ghi cũ chưa có checksum được điền ở lần chạy đầu.
 */
export async function migrate(db: Db, options: { dir: URL; lockId: number; log?: (message: string) => void }): Promise<string[]> {
  const { dir, lockId, log = () => {} } = options;
  const files = (await readdir(dir)).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const { client, done } = await checkout(db);
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [lockId]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    await client.query('ALTER TABLE public.schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT');
    const { rows } = await client.query<{ name: string; checksum: string | null }>('SELECT name, checksum FROM public.schema_migrations');
    const done = new Map(rows.map(row => [row.name, row.checksum]));
    for (const name of files) {
      const sql = await readFile(new URL(name, dir), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) {
        const recorded = done.get(name);
        if (recorded === null) {
          await client.query('UPDATE public.schema_migrations SET checksum = $2 WHERE name = $1', [name, checksum]);
        } else if (recorded !== checksum) {
          throw new Error(`Migration ${name} đã áp nhưng file đã bị sửa (checksum khác). Không sửa file đã áp: hoàn lại file và thêm migration mới.`);
        }
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${name} lỗi: ${(error as Error).message}`, { cause: error });
      }
      applied.push(name);
      log(`Đã áp migration ${name}`);
    }
  } finally {
    let broken = false;
    await client.query('SELECT pg_advisory_unlock($1)', [lockId]).catch(() => { broken = true; });
    done(broken);
  }
  return applied;
}
