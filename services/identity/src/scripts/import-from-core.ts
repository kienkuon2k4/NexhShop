// Chép dữ liệu tài khoản từ database của core (schema identity, trước khi tách service) sang database của identity.
// Dùng một lần khi nâng cấp một môi trường đã có dữ liệu. Chạy lại an toàn: bản ghi đã có thì giữ nguyên.
// Không xóa gì ở database của core; schema identity cũ ở đó có thể xóa tay sau khi kiểm tra xong.
//   CORE_DATABASE_URL=postgres://.../nextshop npm run import:from-core -w @nextshop/identity
import pg from 'pg';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';

const source = process.env.CORE_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop';
const config = loadConfig();
if (source === config.databaseUrl) throw new Error('CORE_DATABASE_URL trùng với database của identity.');

// Thứ tự theo khóa ngoại; cột lấy từ bảng nguồn để không phụ thuộc thứ tự cột.
const TABLES = [
  { name: 'identity.users', key: '(id)' },
  { name: 'identity.user_emails', key: '(email)' },
  { name: 'identity.shipping_addresses', key: '(id)' },
  { name: 'identity.oauth_accounts', key: '(provider, subject)' },
];

if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const target = createDb(config.databaseUrl);
const from = new pg.Client({ connectionString: source });
await from.connect();
try {
  await migrate(target, console.log);
  const { rows: present } = await from.query<{ name: string }>(`
    SELECT table_schema || '.' || table_name AS name FROM information_schema.tables WHERE table_schema = 'identity'`);
  const available = new Set(present.map(row => row.name));
  await withTransaction(target, async client => {
    for (const table of TABLES) {
      if (!available.has(table.name)) {
        console.log(`Bỏ qua ${table.name}: không có ở database nguồn`);
        continue;
      }
      const { rows, fields } = await from.query(`SELECT * FROM ${table.name}`);
      const columns = fields.map(field => field.name);
      let copied = 0;
      for (const row of rows) {
        const values = columns.map(column => row[column]);
        const result = await client.query(
          `INSERT INTO ${table.name} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})
           ON CONFLICT ${table.key} DO NOTHING`, values);
        copied += result.rowCount ?? 0;
      }
      console.log(`${table.name}: chép ${copied}/${rows.length} dòng`);
    }
  });
} finally {
  await from.end();
  await target.end();
}
