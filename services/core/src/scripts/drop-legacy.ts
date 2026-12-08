// Xóa các schema cũ còn trong database của core sau khi tách service: identity (→ service identity),
// ordering (→ service ordering), support (→ service chat).
// Mỗi schema chỉ bị xóa khi mọi bản ghi chính đã có ở database của service mới (đã chạy script import tương ứng).
// Mặc định chỉ kiểm tra và in báo cáo; thêm --confirm để xóa thật. KHÔNG hoàn tác được: sao lưu trước.
//   npm run drop-legacy -w @nextshop/core               # kiểm tra
//   npm run drop-legacy -w @nextshop/core -- --confirm  # xóa
// Địa chỉ database của các service: IDENTITY_DATABASE_URL, ORDERING_DATABASE_URL, CHAT_DATABASE_URL (mặc định như dev).
import pg from 'pg';
import { loadConfig } from '../config.ts';

type Check = {
  schema: string;
  /** Bảng chính và khóa: mọi khóa ở core phải có ở service mới. */
  table: string;
  key: string;
  targetUrl: string;
  importHint: string;
};

const dev = (name: string) => `postgres://nextshop:nextshop@localhost:5432/${name}`;
const CHECKS: Check[] = [
  { schema: 'identity', table: 'identity.users', key: 'id', targetUrl: process.env.IDENTITY_DATABASE_URL ?? dev('nextshop_identity'),
    importHint: 'npm run import:from-core -w @nextshop/identity' },
  { schema: 'ordering', table: 'ordering.orders', key: 'id', targetUrl: process.env.ORDERING_DATABASE_URL ?? dev('nextshop_ordering'),
    importHint: 'npm run import:from-core -w @nextshop/ordering' },
  { schema: 'support', table: 'support.messages', key: 'id', targetUrl: process.env.CHAT_DATABASE_URL ?? dev('nextshop_chat'),
    importHint: 'npm run import:core -w @nextshop/chat' },
];

const confirm = process.argv.includes('--confirm');
const core = new pg.Client({ connectionString: loadConfig().databaseUrl });
await core.connect();

async function missingIn(check: Check): Promise<{ total: number; missing: number } | string> {
  const { rows } = await core.query<{ key: string }>(`SELECT ${check.key}::text AS key FROM ${check.table}`);
  if (!rows.length) return { total: 0, missing: 0 };
  const target = new pg.Client({ connectionString: check.targetUrl });
  try {
    await target.connect();
    const { rows: [row] } = await target.query<{ found: number }>(
      `SELECT count(*)::int AS found FROM ${check.table} WHERE ${check.key}::text = ANY($1)`, [rows.map(r => r.key)]);
    return { total: rows.length, missing: rows.length - row!.found };
  } catch (error) {
    return `không đọc được database của service (${(error as Error).message})`;
  } finally {
    await target.end().catch(() => {});
  }
}

let failed = false;
try {
  const { rows } = await core.query<{ schema_name: string }>(`SELECT schema_name FROM information_schema.schemata`);
  const present = new Set(rows.map(row => row.schema_name));
  const droppable: string[] = [];
  for (const check of CHECKS) {
    if (!present.has(check.schema)) {
      console.log(`- ${check.schema}: không còn, bỏ qua`);
      continue;
    }
    const result = await missingIn(check);
    if (typeof result === 'string') {
      failed = true;
      console.log(`✗ ${check.schema}: ${result}`);
    } else if (result.missing) {
      failed = true;
      console.log(`✗ ${check.schema}: ${result.missing}/${result.total} bản ghi ${check.table} chưa có ở service mới. Chạy: ${check.importHint}`);
    } else {
      droppable.push(check.schema);
      console.log(`✓ ${check.schema}: đủ ${result.total} bản ghi ${check.table} ở service mới`);
    }
  }
  if (!droppable.length) {
    console.log('Không có schema nào để xóa.');
  } else if (!confirm) {
    console.log(`Kiểm tra xong. Chạy lại với --confirm để xóa: ${droppable.join(', ')}`);
  } else {
    await core.query('BEGIN');
    for (const schema of droppable) await core.query(`DROP SCHEMA ${schema} CASCADE`);
    await core.query('COMMIT');
    console.log(`Đã xóa: ${droppable.join(', ')}`);
  }
} finally {
  await core.end();
}
if (failed) process.exitCode = 1;
