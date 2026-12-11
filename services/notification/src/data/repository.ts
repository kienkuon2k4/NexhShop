import { randomUUID } from 'node:crypto';
import type { NotificationDto, NotificationListDto, OrderStatusChangedPayload } from '@nextshop/contracts';
import type { Queryable, TxClient } from '@nextshop/platform/db';
import { emailHtml, type Draft } from '../domain/templates.ts';

/** Kênh Postgres NOTIFY: phát khi transaction ghi thông báo commit (payload: id người nhận). */
export const CHANNEL = 'notification_created';

type NotificationRow = {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read_at: Date | null;
  created_at: Date;
};

export const toDto = (row: NotificationRow): NotificationDto => ({
  id: String(row.id),
  kind: row.kind,
  title: row.title,
  body: row.body,
  link: row.link,
  read: row.read_at !== null,
  createdAt: row.created_at.toISOString(),
});

/**
 * Ghi thông báo (và email kèm theo, chờ tiến trình gửi) trong transaction của consumer. pg_notify chỉ được phát khi
 * transaction commit, nên kết nối SSE không bao giờ thấy thông báo chưa ghi xong hoặc bị rollback.
 */
export async function insertDrafts(client: TxClient, drafts: Draft[], webUrl: string, event?: OrderStatusChangedPayload) {
  for (const draft of drafts) {
    const { rows: [row] } = await client.query<{ id: number }>(`
      INSERT INTO notification.notifications (user_id, kind, title, body, link)
      VALUES ($1, $2, $3, $4, $5) RETURNING id`, [draft.userId, draft.kind, draft.title, draft.body, draft.link]);
    if (draft.email) {
      await client.query(`
        INSERT INTO notification.emails (id, notification_id, user_id, subject, html, status)
        VALUES ($1, $2, $3, $4, $5, 'PENDING')`,
      [randomUUID(), row!.id, draft.userId, draft.title, emailHtml(draft, webUrl, event)]);
    }
    await client.query('SELECT pg_notify($1, $2)', [CHANNEL, draft.userId]);
  }
}

const COLUMNS = 'id, kind, title, body, link, read_at, created_at';

export async function listForUser(db: Queryable, userId: string, options: { before?: number; limit?: number } = {}): Promise<NotificationListDto> {
  const limit = Math.min(options.limit ?? 20, 50);
  const [list, unread] = await Promise.all([
    db.query<NotificationRow>(`
      SELECT ${COLUMNS} FROM notification.notifications
      WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`, [userId, options.before ?? null, limit]),
    unreadCount(db, userId),
  ]);
  return { notifications: list.rows.map(toDto), unread };
}

export async function unreadCount(db: Queryable, userId: string) {
  const { rows: [row] } = await db.query<{ count: number }>(`
    SELECT count(*)::int AS count FROM notification.notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]);
  return row!.count;
}

/** Thông báo mới hơn `afterId` (SSE gửi bù sau khi nối lại), cũ trước. */
export async function newerThan(db: Queryable, userId: string, afterId: number, limit = 50) {
  const { rows } = await db.query<NotificationRow>(`
    SELECT ${COLUMNS} FROM notification.notifications WHERE user_id = $1 AND id > $2 ORDER BY id LIMIT $3`,
  [userId, afterId, limit]);
  return rows.map(toDto);
}

export async function latestId(db: Queryable, userId: string) {
  const { rows: [row] } = await db.query<{ id: number | null }>(`
    SELECT max(id) AS id FROM notification.notifications WHERE user_id = $1`, [userId]);
  return row?.id ?? 0;
}

/** Đánh dấu đã đọc: các id cho trước, hoặc tất cả khi không truyền id. Trả số chưa đọc còn lại. */
export async function markRead(db: Queryable, userId: string, ids?: number[]) {
  await db.query(`
    UPDATE notification.notifications SET read_at = now()
    WHERE user_id = $1 AND read_at IS NULL AND ($2::bigint[] IS NULL OR id = ANY($2))`, [userId, ids?.length ? ids : null]);
  return unreadCount(db, userId);
}
