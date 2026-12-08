import { randomUUID } from 'node:crypto';
import type { ModerationEntryDto, ModerationKind, ModerationStatus, UserDto } from '@nextshop/contracts';
import type { Queryable } from '../../data/db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import type { UserDirectory } from '../../clients/users.ts';

type EntryRow = {
  id: string; kind: ModerationKind; action: 'create' | 'edit' | null; target_id: string; submitted_by: string;
  payload: ModerationEntryDto['payload']; categories: string[]; status: ModerationStatus; reason: string | null;
  created_at: Date; decided_at: Date | null; decided_by: string | null;
};

/** Tên người gửi / người duyệt lấy từ `users` (đã tra trước). */
function toEntries(rows: EntryRow[], users: Map<string, UserDto>): ModerationEntryDto[] {
  return rows.map(row => ({
    id: row.id,
    kind: row.kind,
    action: row.action,
    targetId: row.target_id,
    submittedBy: row.submitted_by,
    submittedByName: users.get(row.submitted_by)?.name ?? '',
    payload: row.payload,
    categories: row.categories,
    status: row.status,
    reason: row.reason,
    createdAt: row.created_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    decidedByName: row.decided_by ? users.get(row.decided_by)?.name ?? null : null,
  }));
}

export async function listEntries(db: Queryable, users: UserDirectory,
  filter: { submittedBy?: string; kind?: ModerationKind; id?: string } = {}) {
  const { rows } = await db.query<EntryRow>(`
    SELECT * FROM moderation.entries
    WHERE ($1::text IS NULL OR submitted_by = $1) AND ($2::text IS NULL OR kind = $2) AND ($3::text IS NULL OR id = $3)
    ORDER BY (status = 'PENDING') DESC, created_at DESC LIMIT 300`,
  [filter.submittedBy ?? null, filter.kind ?? null, filter.id ?? null]);
  const names = await users.findUsers(rows.flatMap(row => [row.submitted_by, ...(row.decided_by ? [row.decided_by] : [])]));
  return toEntries(rows, names);
}

/** Có bản chờ duyệt của người này cho cùng nội dung chưa. */
export async function hasPending(db: Queryable, kind: ModerationKind, targetId: string, submittedBy: string) {
  const { rowCount } = await db.query(`
    SELECT 1 FROM moderation.entries WHERE kind = $1 AND target_id = $2 AND submitted_by = $3 AND status = 'PENDING'`,
  [kind, targetId, submittedBy]);
  return !!rowCount;
}

const alreadyPending = () => new AppError(409, 'MODERATION_PENDING', 'Nội dung này đang chờ quản trị viên duyệt.');

/** Đưa nội dung bị gắn cờ vào hàng đợi; mỗi người một bản chờ duyệt cho cùng nội dung. */
export async function enqueue(db: Queryable, submitter: UserDto, entry: {
  kind: ModerationKind; action?: 'create' | 'edit'; targetId: string;
  payload: ModerationEntryDto['payload']; categories: string[];
}) {
  try {
    const { rows } = await db.query<EntryRow>(`
      INSERT INTO moderation.entries (id, kind, action, target_id, submitted_by, payload, categories)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [`mod-${randomUUID()}`, entry.kind, entry.action ?? null, entry.targetId, submitter.id, entry.payload, entry.categories]);
    return toEntries(rows, new Map([[submitter.id, submitter]]))[0];
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw alreadyPending();
    throw error;
  }
}

export { alreadyPending };

/**
 * Nhận quyết định cho một mục đang chờ (chỉ một quản trị viên thắng nếu bấm cùng lúc).
 * Trả về mục ở trạng thái trước khi quyết định để nơi gọi áp dụng nội dung.
 */
export async function claim(db: Queryable, admin: UserDto, id: string, status: Exclude<ModerationStatus, 'PENDING'>, reason?: string) {
  const { rows: [row] } = await db.query<EntryRow>(`
    UPDATE moderation.entries SET status = $2, reason = $3, decided_at = now(), decided_by = $4
    WHERE id = $1 AND status = 'PENDING' RETURNING *`, [id, status, reason || null, admin.id]);
  // Tên người gửi không cần ở đây: nơi gọi chỉ dùng nội dung để áp dụng.
  if (row) return toEntries([row], new Map([[admin.id, admin]]))[0];
  const exists = await db.query(`SELECT 1 FROM moderation.entries WHERE id = $1`, [id]);
  if (!exists.rowCount) throw notFound('nội dung kiểm duyệt');
  throw new AppError(409, 'MODERATION_DECIDED', 'Nội dung này đã được xử lý.');
}

/** Hoàn lại trạng thái chờ khi áp dụng nội dung đã duyệt thất bại. */
export async function unclaim(db: Queryable, id: string) {
  await db.query(`
    UPDATE moderation.entries SET status = 'PENDING', reason = NULL, decided_at = NULL, decided_by = NULL WHERE id = $1`, [id]);
}
