// Chép đơn hàng từ database của core (schema ordering, trước khi tách service) sang database của ordering.
// Dùng một lần khi nâng cấp một môi trường đã có dữ liệu. Chạy lại an toàn: bản ghi đã có thì giữ nguyên.
// Không xóa gì ở database của core; schema ordering cũ ở đó có thể xóa tay sau khi kiểm tra xong.
// Core cần áp migration 0007 (bảng catalog.reservations dựng từ chính các đơn này) để hủy/xuất kho đơn cũ được.
//   CORE_DATABASE_URL=postgres://.../nextshop npm run import:from-core -w @nextshop/ordering
import pg from 'pg';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';

const source = process.env.CORE_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop';
const config = loadConfig();
if (source === config.databaseUrl) throw new Error('CORE_DATABASE_URL trùng với database của ordering.');

// Thứ tự theo khóa ngoại. checkouts của core chỉ có (id, buyer_id): phần còn lại lấy từ đơn đầu tiên của lần đặt đó.
const CHECKOUTS = `
  SELECT c.id, c.buyer_id, 'COMPLETED' AS status, o.payment_method, o.shipping_method, o.shipping_address, o.note,
    '{}'::jsonb AS request, c.created_at, c.created_at AS updated_at
  FROM ordering.checkouts c
  JOIN LATERAL (SELECT * FROM ordering.orders WHERE checkout_id = c.id ORDER BY order_number LIMIT 1) o ON true`;
const TABLES = [
  { name: 'ordering.checkouts', key: '(id)', select: CHECKOUTS },
  { name: 'ordering.orders', key: '(id)', select: 'SELECT * FROM ordering.orders' },
  { name: 'ordering.order_items', key: '(order_id, line_no)', select: 'SELECT * FROM ordering.order_items' },
  { name: 'ordering.order_events', key: '(id)', select: 'SELECT * FROM ordering.order_events' },
  { name: 'ordering.returns', key: '(id)', select: 'SELECT * FROM ordering.returns' },
  { name: 'ordering.return_items', key: '(return_id, product_id)', select: 'SELECT * FROM ordering.return_items' },
];

// pg trả JSONB thành object/array; ghi lại dưới dạng chuỗi JSON.
const toParam = (value: unknown) =>
  value !== null && typeof value === 'object' && !(value instanceof Date) ? JSON.stringify(value) : value;

if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const target = createDb(config.databaseUrl);
const from = new pg.Client({ connectionString: source });
await from.connect();
try {
  await migrate(target, console.log);
  const present = await from.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'ordering' AND table_name = 'orders'`);
  if (!present.rowCount) {
    console.log('Database nguồn không có schema ordering: không có gì để chép.');
  } else {
    await withTransaction(target, async client => {
      for (const table of TABLES) {
        const { rows, fields } = await from.query(table.select);
        const columns = fields.map(field => field.name);
        let copied = 0;
        for (const row of rows) {
          const result = await client.query(
            `INSERT INTO ${table.name} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})
             ON CONFLICT ${table.key} DO NOTHING`, columns.map(column => toParam(row[column])));
          copied += result.rowCount ?? 0;
        }
        console.log(`${table.name}: chép ${copied}/${rows.length} dòng`);
      }
      // Id nhật ký và số đơn tiếp tục sau dữ liệu đã chép.
      await client.query(`SELECT setval('ordering.order_events_id_seq', GREATEST((SELECT max(id) FROM ordering.order_events), 1))`);
      const { rows: [seq] } = await from.query<{ last_value: string }>(`SELECT last_value FROM ordering.order_number_seq`);
      await client.query(`SELECT setval('ordering.order_number_seq',
        GREATEST($1::bigint, (SELECT last_value FROM ordering.order_number_seq)))`, [seq.last_value]);
    });
  }
} finally {
  await from.end();
  await target.end();
}
