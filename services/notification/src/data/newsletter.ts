import type { Queryable, TxClient } from '@nextshop/platform/db';

/** Khoảng tối thiểu giữa hai yêu cầu đăng ký của cùng một email (chống dùng form để spam hộp thư người khác). */
export const COOLDOWN_SECONDS = 60;
export const CONFIRM_TTL_HOURS = 24;

export type SubscribeOutcome =
  | { kind: 'cooldown' }
  /** Đã là người nhận: không gửi gì thêm (trả lời vẫn như mọi trường hợp khác). */
  | { kind: 'already' }
  | { kind: 'confirm'; unsubscribeToken: string };

/**
 * Ghi yêu cầu đăng ký trong transaction (khóa dòng của email): chưa có thì tạo PENDING, đã hủy thì về PENDING,
 * đang PENDING thì thay token xác nhận (link cũ hết hiệu lực).
 */
export async function requestSubscription(client: TxClient, email: string, confirmHash: string, newUnsubscribeToken: string): Promise<SubscribeOutcome> {
  const { rows: [row] } = await client.query<{ status: string; cooling: boolean; unsubscribe_token: string }>(`
    SELECT status, unsubscribe_token, last_requested_at > now() - make_interval(secs => $2) AS cooling
    FROM notification.newsletter_subscribers WHERE email = $1 FOR UPDATE`, [email, COOLDOWN_SECONDS]);
  if (row?.cooling) return { kind: 'cooldown' };
  if (row?.status === 'SUBSCRIBED') {
    await client.query(`UPDATE notification.newsletter_subscribers SET last_requested_at = now() WHERE email = $1`, [email]);
    return { kind: 'already' };
  }
  if (row) {
    await client.query(`
      UPDATE notification.newsletter_subscribers
      SET status = 'PENDING', confirm_token_hash = $2, confirm_expires_at = now() + make_interval(hours => $3),
          last_requested_at = now(), updated_at = now()
      WHERE email = $1`, [email, confirmHash, CONFIRM_TTL_HOURS]);
    return { kind: 'confirm', unsubscribeToken: row.unsubscribe_token };
  }
  await client.query(`
    INSERT INTO notification.newsletter_subscribers (email, status, confirm_token_hash, confirm_expires_at, unsubscribe_token)
    VALUES ($1, 'PENDING', $2, now() + make_interval(hours => $3), $4)`, [email, confirmHash, CONFIRM_TTL_HOURS, newUnsubscribeToken]);
  return { kind: 'confirm', unsubscribeToken: newUnsubscribeToken };
}

/** Gửi email thất bại: cho thử lại ngay, và bỏ token vừa tạo. */
export async function releaseRequest(db: Queryable, email: string) {
  await db.query(`
    UPDATE notification.newsletter_subscribers
    SET last_requested_at = now() - interval '1 day', confirm_token_hash = NULL, confirm_expires_at = NULL
    WHERE email = $1 AND status = 'PENDING'`, [email]);
}

export async function confirm(db: Queryable, confirmHash: string): Promise<string | null> {
  const { rows: [row] } = await db.query<{ email: string }>(`
    UPDATE notification.newsletter_subscribers
    SET status = 'SUBSCRIBED', confirmed_at = now(), confirm_token_hash = NULL, confirm_expires_at = NULL, updated_at = now()
    WHERE confirm_token_hash = $1 AND status = 'PENDING' AND confirm_expires_at > now()
    RETURNING email`, [confirmHash]);
  return row?.email ?? null;
}

/** Hủy theo token trong link; bấm lại link hủy vẫn thành công (idempotent). */
export async function unsubscribe(db: Queryable, unsubscribeToken: string): Promise<string | null> {
  const { rows: [row] } = await db.query<{ email: string }>(`
    UPDATE notification.newsletter_subscribers
    SET status = 'UNSUBSCRIBED', unsubscribed_at = COALESCE(unsubscribed_at, now()),
        confirm_token_hash = NULL, confirm_expires_at = NULL, updated_at = now()
    WHERE unsubscribe_token = $1
    RETURNING email`, [unsubscribeToken]);
  return row?.email ?? null;
}
