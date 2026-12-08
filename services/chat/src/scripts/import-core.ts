// Chuyển hội thoại hỗ trợ từ database của core (schema support, trước khi tách service chat) sang database của chat.
// Chạy một lần khi nâng cấp: CORE_DATABASE_URL=... npm run import:core -w @nextshop/chat
// Chạy lại không tạo bản trùng: hội thoại đã có ở chat được giữ nguyên, tin nhắn giữ nguyên id.
import pg from 'pg';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';

const sourceUrl = process.env.CORE_DATABASE_URL;
if (!sourceUrl) {
  console.error('Cần đặt CORE_DATABASE_URL (database của core có schema support).');
  process.exit(1);
}
const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
const source = new pg.Client({ connectionString: sourceUrl });
await source.connect();
try {
  await migrate(db);
  const exists = await source.query(`SELECT 1 FROM information_schema.tables WHERE table_schema = 'support' AND table_name = 'messages'`);
  if (!exists.rowCount) {
    console.log('Core không còn schema support: không có gì để chuyển.');
  } else {
    const conversations = (await source.query('SELECT * FROM support.conversations')).rows;
    const messages = (await source.query('SELECT * FROM support.messages ORDER BY id')).rows;
    const result = await withTransaction(db, async client => {
      let imported = 0;
      let copied = 0;
      for (const c of conversations) {
        const { rowCount } = await client.query(`
          INSERT INTO support.conversations (user_id, agent_requested, unread_for_admin, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [c.user_id, c.agent_requested, c.unread_for_admin, c.created_at, c.updated_at]);
        if (!rowCount) continue;
        imported++;
        for (const m of messages.filter(message => message.user_id === c.user_id)) {
          await client.query(`
            INSERT INTO support.messages (id, user_id, sender, sender_id, sender_name, text, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
          [m.id, m.user_id, m.sender, m.sender_id, m.sender_name, m.text, m.created_at]);
          copied++;
        }
      }
      // Tin mới ở chat tiếp tục sau id lớn nhất đã chuyển.
      await client.query(`SELECT setval('support.messages_id_seq', GREATEST((SELECT max(id) FROM support.messages), 1))`);
      return { imported, copied };
    });
    console.log(`Đã chuyển ${result.imported}/${conversations.length} hội thoại, ${result.copied} tin nhắn (hội thoại đã có ở chat được giữ nguyên).`);
  }
} finally {
  await source.end();
  await db.end();
}
