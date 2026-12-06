import type { SupportConversationDto, SupportMessageDto, UserDto } from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '../../db.ts';
import { notFound } from '../../http/errors.ts';
import type { UserDirectory } from '../../users.ts';
import { findShop } from '../shops/repository.ts';

type ConversationRow = { user_id: string; agent_requested: boolean; unread_for_admin: number; updated_at: Date };
type MessageRow = { id: number; user_id: string; sender: SupportMessageDto['sender']; sender_name: string; text: string; created_at: Date };

const MESSAGES_PER_CONVERSATION = 200;
export const AGENT_NAME = '🛡️ Quản Trị Viên Sàn (Admin Support)';
const AGENT_NOTICE = '🔔 Đã kết nối với Tổng Đài Quản Trị Viên trực ca! Mọi tin nhắn của bạn sẽ được chuyển thẳng tới màn hình Quản Trị Viên Sàn.';

async function toConversations(db: Queryable, directory: UserDirectory, rows: ConversationRow[]): Promise<SupportConversationDto[]> {
  if (!rows.length) return [];
  const ids = rows.map(row => row.user_id);
  const users = await directory.findUsers(ids);
  // N tin gần nhất của mỗi hội thoại, theo thứ tự thời gian.
  const { rows: messages } = await db.query<MessageRow>(`
    SELECT * FROM (
      SELECT m.*, row_number() OVER (PARTITION BY user_id ORDER BY id DESC) AS rn
      FROM support.messages m WHERE user_id = ANY($1)
    ) t WHERE rn <= $2 ORDER BY id`, [ids, MESSAGES_PER_CONVERSATION]);
  const shops = await Promise.all(ids.map(id => users.get(id)?.role === 'SELLER' ? findShop(db, id) : null));
  return rows.map((row, index) => {
    const user = users.get(row.user_id);
    return {
      id: row.user_id,
      userId: row.user_id,
      userEmail: user?.email ?? '',
      userName: user?.name ?? '',
      userRole: user?.role ?? 'CUSTOMER',
      shopName: shops[index]?.shopName ?? null,
      isConnectingAgent: row.agent_requested,
      unreadCountForAdmin: row.unread_for_admin,
      updatedAt: row.updated_at.toISOString(),
      messages: messages.filter(message => message.user_id === row.user_id).map(message => ({
        id: String(message.id),
        sender: message.sender,
        senderName: message.sender_name,
        text: message.text,
        at: message.created_at.toISOString(),
      })),
    };
  });
}

/** Hội thoại của người dùng; null nếu chưa nhắn lần nào. */
export async function findConversation(db: Queryable, users: UserDirectory, userId: string) {
  const { rows } = await db.query<ConversationRow>(`SELECT * FROM support.conversations WHERE user_id = $1`, [userId]);
  return (await toConversations(db, users, rows))[0] ?? null;
}

export async function listConversations(db: Queryable, users: UserDirectory) {
  const { rows } = await db.query<ConversationRow>(
    `SELECT * FROM support.conversations ORDER BY updated_at DESC LIMIT 200`);
  return toConversations(db, users, rows);
}

async function addMessage(client: Queryable, userId: string, message: {
  sender: SupportMessageDto['sender']; senderId: string | null; senderName: string; text: string;
}) {
  await client.query(`
    INSERT INTO support.messages (user_id, sender, sender_id, sender_name, text) VALUES ($1, $2, $3, $4, $5)`,
  [userId, message.sender, message.senderId, message.senderName, message.text]);
}

async function ensureConversation(client: Queryable, userId: string) {
  await client.query(`INSERT INTO support.conversations (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
}

/** Người dùng nhắn cho ban quản trị: hội thoại chuyển sang chờ quản trị viên. */
export async function sendUserMessage(db: Db, users: UserDirectory, user: UserDto, text: string) {
  await withTransaction(db, async client => {
    await ensureConversation(client, user.id);
    await addMessage(client, user.id, { sender: 'user', senderId: user.id, senderName: user.name, text });
    await client.query(`
      UPDATE support.conversations SET agent_requested = true, unread_for_admin = unread_for_admin + 1, updated_at = now()
      WHERE user_id = $1`, [user.id]);
  });
  return (await findConversation(db, users, user.id))!;
}

export async function requestAgent(db: Db, users: UserDirectory, user: UserDto) {
  await withTransaction(db, async client => {
    await ensureConversation(client, user.id);
    const { rows: [row] } = await client.query<{ agent_requested: boolean }>(
      `SELECT agent_requested FROM support.conversations WHERE user_id = $1 FOR UPDATE`, [user.id]);
    if (row.agent_requested) return;
    await addMessage(client, user.id, { sender: 'bot', senderId: null, senderName: 'Hệ Thống', text: AGENT_NOTICE });
    await client.query(`
      UPDATE support.conversations SET agent_requested = true, unread_for_admin = unread_for_admin + 1, updated_at = now()
      WHERE user_id = $1`, [user.id]);
  });
  return (await findConversation(db, users, user.id))!;
}

export async function switchToBot(db: Db, users: UserDirectory, user: UserDto) {
  await db.query(`UPDATE support.conversations SET agent_requested = false WHERE user_id = $1`, [user.id]);
  return findConversation(db, users, user.id);
}

export async function sendAgentMessage(db: Db, users: UserDirectory, admin: UserDto, userId: string, text: string) {
  await withTransaction(db, async client => {
    const { rowCount } = await client.query(
      `SELECT 1 FROM support.conversations WHERE user_id = $1 FOR UPDATE`, [userId]);
    if (!rowCount) throw notFound('hội thoại');
    await addMessage(client, userId, { sender: 'agent', senderId: admin.id, senderName: AGENT_NAME, text });
    await client.query(`
      UPDATE support.conversations SET unread_for_admin = 0, updated_at = now() WHERE user_id = $1`, [userId]);
  });
  return (await findConversation(db, users, userId))!;
}

export async function markReadByAdmin(db: Queryable, userId: string) {
  const { rowCount } = await db.query(`UPDATE support.conversations SET unread_for_admin = 0 WHERE user_id = $1`, [userId]);
  if (!rowCount) throw notFound('hội thoại');
}

/** Dữ liệu demo: tạo hội thoại với các tin có sẵn nếu người dùng chưa có hội thoại. */
export async function seedConversation(db: Db, userId: string, messages: Array<{
  sender: SupportMessageDto['sender']; senderName: string; text: string; minutesAgo: number;
}>, unread: number) {
  await withTransaction(db, async client => {
    const { rowCount } = await client.query(`
      INSERT INTO support.conversations (user_id, agent_requested, unread_for_admin) VALUES ($1, true, $2)
      ON CONFLICT DO NOTHING`, [userId, unread]);
    if (!rowCount) return;
    for (const message of messages) {
      await client.query(`
        INSERT INTO support.messages (user_id, sender, sender_name, text, created_at)
        VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5))`,
      [userId, message.sender, message.senderName, message.text, message.minutesAgo]);
    }
    await client.query(`UPDATE support.conversations SET updated_at = now() - make_interval(mins => $2) WHERE user_id = $1`,
      [userId, Math.min(...messages.map(message => message.minutesAgo))]);
  });
}
