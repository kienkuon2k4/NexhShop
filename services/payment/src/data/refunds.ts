import {
  ORDER_REFUNDED,
  REFUND_ACCOUNT_NEEDED,
  bankName,
  refundAccountSchema,
  type OrderRefundRequiredPayload,
  type OrderRefundedPayload,
  type PaymentIssueDto,
  type RefundAccount,
  type RefundAccountDto,
  type RefundAccountNeededPayload,
  type RefundDto,
  type RefundState,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import { enqueueEvent } from '@nextshop/platform/messaging';
import type { Provider } from '../clients/provider.ts';

const PRODUCER = 'payment';

/** Được tự hoàn những khoản nào: cổng hoàn được về đâu và tối đa bao nhiêu tiền. */
export type RefundPolicy = { refundsTo: Provider['refundsTo']; max: number };

export type RefundRow = {
  id: string; order_id: string; return_id: string | null; checkout_id: string; order_number: string; buyer_id: string;
  payment_method: string; amount: string; reason: string; state: RefundState; bank_bin: string | null;
  account_number: string | null; account_name: string | null; attempts: number; last_error: string | null;
  provider_ref: string | null; resolved_at: Date | null; resolved_by: string | null; created_at: Date;
};
type AccountColumns = { bank_bin: string; account_number: string; account_name: string };

export const accountOf = (row: { [K in keyof AccountColumns]: string | null }): RefundAccount | null =>
  row.bank_bin && row.account_number
    ? { bankBin: row.bank_bin, accountNumber: row.account_number, accountName: row.account_name ?? '' } : null;

/** Thẻ hoàn về thẻ; cách khác chuyển khoản tới `account`. Vượt mức, hoặc cổng không hoàn được, thì hoàn tay. */
function initialState(method: string, amount: number, account: RefundAccount | null, { refundsTo, max }: RefundPolicy): RefundState {
  const target = method === 'CARD' ? 'CARD' : 'BANK';
  if (target === 'BANK' && !account) return 'NEEDS_ACCOUNT';
  return refundsTo.includes(target) && amount <= max ? 'QUEUED' : 'MANUAL';
}

async function savedAccount(db: Queryable, buyerId: string) {
  const { rows: [row] } = await db.query<AccountColumns>(`SELECT * FROM payment.refund_accounts WHERE buyer_id = $1`, [buyerId]);
  return row ? accountOf(row) : null;
}

/** Mỗi người mua một lượt: khoản hoàn mới và tài khoản vừa thêm không bỏ lỡ nhau. */
const lockBuyer = (client: Queryable, buyerId: string) =>
  client.query(`SELECT pg_advisory_xact_lock(hashtext('refund:' || $1))`, [buyerId]);

/** Tài khoản đã chuyển khoản cho lần đặt hàng (webhook ghi lại); null khi ngân hàng không báo hoặc che số. */
async function payerAccount(db: Queryable, checkoutId: string) {
  const { rows } = await db.query<{ raw: Record<string, unknown> }>(`
    SELECT raw FROM payment.transactions WHERE checkout_id = $1 AND outcome = 'APPLIED' ORDER BY occurred_at DESC`, [checkoutId]);
  for (const { raw } of rows) {
    const account = refundAccountSchema.safeParse({
      bankBin: raw.counterAccountBankId, accountNumber: raw.counterAccountNumber, accountName: raw.counterAccountName,
    });
    if (account.success) return account.data;
  }
  return null;
}

/**
 * Ordering báo đơn đã thanh toán bị hủy, hoặc trả hàng được duyệt: thêm khoản cần hoàn (nhận lặp thì bỏ qua).
 * Tiền chuyển khoản trả về đúng tài khoản đã chuyển; không biết tài khoản đó (hoặc đơn trả tiền mặt) thì về tài khoản
 * người mua đã lưu; chưa lưu thì báo người mua thêm.
 */
export async function addRefund(client: Queryable, refund: OrderRefundRequiredPayload, policy: RefundPolicy) {
  await lockBuyer(client, refund.buyerId);
  const account = refund.paymentMethod === 'CARD' ? null
    : await payerAccount(client, refund.checkoutId) ?? await savedAccount(client, refund.buyerId);
  const state = initialState(refund.paymentMethod, refund.amount, account, policy);
  const { rowCount } = await client.query(`
    INSERT INTO payment.refunds (order_id, checkout_id, order_number, buyer_id, payment_method, amount, reason, return_id,
      state, bank_bin, account_number, account_name, next_attempt_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now()) ON CONFLICT ((coalesce(return_id, order_id))) DO NOTHING`,
  [refund.orderId, refund.checkoutId, refund.orderNumber, refund.buyerId, refund.paymentMethod, refund.amount, refund.reason,
    refund.returnId ?? null, state, account?.bankBin ?? null, account?.accountNumber ?? null, account?.accountName ?? null]);
  if (!rowCount || state !== 'NEEDS_ACCOUNT') return;
  const payload: RefundAccountNeededPayload = {
    orderId: refund.orderId, orderNumber: refund.orderNumber, buyerId: refund.buyerId, amount: refund.amount,
  };
  await enqueueEvent(client, { producer: PRODUCER, type: REFUND_ACCOUNT_NEEDED, correlationId: refund.checkoutId, payload });
}

/** Tài khoản nhận hoàn của người mua, số tài khoản che bớt. */
export async function refundAccountOf(db: Queryable, buyerId: string): Promise<RefundAccountDto> {
  const account = await savedAccount(db, buyerId);
  const { rows } = await db.query<{ order_number: string; amount: string }>(`
    SELECT order_number, amount FROM payment.refunds WHERE buyer_id = $1 AND state = 'NEEDS_ACCOUNT' ORDER BY created_at`, [buyerId]);
  return {
    account: account && {
      bankName: bankName(account.bankBin), accountNumber: `•••• ${account.accountNumber.slice(-4)}`, accountName: account.accountName,
    },
    waiting: rows.map(row => ({ orderNumber: row.order_number, amount: Number(row.amount) })),
  };
}

/** Lưu tài khoản nhận hoàn; các khoản đang chờ tài khoản được hoàn tới đó. */
export async function saveRefundAccount(db: Db, buyerId: string, account: RefundAccount, policy: RefundPolicy) {
  await withTransaction(db, async client => {
    await lockBuyer(client, buyerId);
    await client.query(`
      INSERT INTO payment.refund_accounts (buyer_id, bank_bin, account_number, account_name) VALUES ($1, $2, $3, $4)
      ON CONFLICT (buyer_id) DO UPDATE SET bank_bin = $2, account_number = $3, account_name = $4, updated_at = now()`,
    [buyerId, account.bankBin, account.accountNumber, account.accountName]);
    const { rows } = await client.query<RefundRow>(`
      SELECT * FROM payment.refunds WHERE buyer_id = $1 AND state = 'NEEDS_ACCOUNT' FOR UPDATE`, [buyerId]);
    for (const row of rows) {
      await client.query(`
        UPDATE payment.refunds SET state = $2, bank_bin = $3, account_number = $4, account_name = $5, next_attempt_at = now()
        WHERE id = $1`,
      [row.id, initialState(row.payment_method, Number(row.amount), account, policy),
        account.bankBin, account.accountNumber, account.accountName]);
    }
  });
}

export async function deleteRefundAccount(db: Queryable, buyerId: string) {
  await db.query(`DELETE FROM payment.refund_accounts WHERE buyer_id = $1`, [buyerId]);
}

// ---- Tiến trình tự hoàn ----

/** Nhận các khoản đến hạn và giữ chỗ trong `leaseMs`: tiến trình chết giữa chừng thì sau đó bản khác làm tiếp. */
export async function claimDueRefunds(db: Queryable, limit: number, leaseMs: number) {
  const { rows } = await db.query<RefundRow>(`
    UPDATE payment.refunds SET state = 'SENDING', attempts = attempts + 1, next_attempt_at = now() + make_interval(secs => $1)
    WHERE id IN (
      SELECT id FROM payment.refunds WHERE state IN ('QUEUED', 'SENDING') AND next_attempt_at <= now()
      ORDER BY next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED)
    RETURNING *`, [leaseMs / 1000, limit]);
  return rows;
}

export async function retryRefund(db: Queryable, id: string, afterMs: number, error: string | null) {
  await db.query(`
    UPDATE payment.refunds SET next_attempt_at = now() + make_interval(secs => $2), last_error = $3 WHERE id = $1 AND state = 'SENDING'`,
  [id, afterMs / 1000, error]);
}

/** Không tự hoàn được: chuyển quản trị viên. */
export async function handOverRefund(db: Queryable, id: string, error: string) {
  await db.query(`UPDATE payment.refunds SET state = 'MANUAL', last_error = $2 WHERE id = $1 AND state = 'SENDING'`, [id, error]);
}

export const AUTOMATIC = 'system';

/** Đã hoàn tiền: ghi nhận và báo ordering để người mua thấy trên đơn. Trả về false nếu khoản không ở `states`. */
async function finishRefund(db: Db, where: { column: 'id' | 'coalesce(return_id, order_id)'; value: string; states: RefundState[] },
  by: string, reference: string | null) {
  return withTransaction(db, async client => {
    const { rows: [refund] } = await client.query<RefundRow & { resolved_at: Date }>(`
      UPDATE payment.refunds SET state = 'DONE', resolved_at = now(), resolved_by = $3, provider_ref = $4, last_error = NULL
      WHERE ${where.column} = $1 AND state = ANY($2) RETURNING *`, [where.value, where.states, by, reference]);
    if (!refund) return false;
    const payload: OrderRefundedPayload = {
      orderId: refund.order_id, ...(refund.return_id ? { returnId: refund.return_id } : {}), refundedAt: refund.resolved_at.toISOString(),
    };
    await enqueueEvent(client, { producer: PRODUCER, type: ORDER_REFUNDED, correlationId: refund.checkout_id, payload });
    return true;
  });
}

export const completeRefund = (db: Db, id: string, reference: string) =>
  finishRefund(db, { column: 'id', value: id, states: ['SENDING'] }, AUTOMATIC, reference);

/** Quản trị viên đã hoàn tay cho đơn bị hủy hoặc yêu cầu trả hàng `ref`. Khoản hệ thống đang hoàn thì không được. */
export async function resolveRefund(db: Db, adminId: string, ref: string) {
  if (await finishRefund(db, { column: 'coalesce(return_id, order_id)', value: ref, states: ['MANUAL', 'NEEDS_ACCOUNT'] }, adminId, null)) return;
  const { rowCount } = await db.query(`
    SELECT 1 FROM payment.refunds WHERE coalesce(return_id, order_id) = $1 AND state IN ('QUEUED', 'SENDING')`, [ref]);
  if (rowCount) throw new AppError(409, 'REFUND_IN_PROGRESS', 'Hệ thống đang tự hoàn khoản này, đừng chuyển tiền nữa.');
  throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khoản cần xử lý (hoặc đã xử lý).');
}

// ---- Màn hình quản trị ----

const PAYMENT_LABELS: Record<string, string> = { COD: 'COD', VIETQR: 'VietQR', CARD: 'thẻ' };

/** Khoản chưa hoàn, kèm tài khoản người mua để quản trị viên chuyển khoản. */
export async function openRefundIssues(db: Queryable): Promise<PaymentIssueDto[]> {
  // Người mua sửa tài khoản sau khi tự hoàn thất bại: hiện tài khoản mới.
  const { rows } = await db.query<RefundRow>(`
    SELECT refund.*,
      coalesce(saved.bank_bin, refund.bank_bin) AS bank_bin,
      coalesce(saved.account_number, refund.account_number) AS account_number,
      coalesce(saved.account_name, refund.account_name) AS account_name
    FROM payment.refunds refund
    LEFT JOIN payment.refund_accounts saved ON saved.buyer_id = refund.buyer_id AND refund.state = 'MANUAL' AND refund.payment_method <> 'CARD'
    WHERE refund.resolved_at IS NULL ORDER BY refund.created_at DESC LIMIT 200`);
  return rows.map(row => {
    const account = accountOf(row);
    return {
      id: `refund:${row.return_id ?? row.order_id}`, kind: 'REFUND_REQUIRED', checkoutId: row.checkout_id, amount: Number(row.amount),
      reference: null, occurredAt: row.created_at.toISOString(),
      description: `Đơn ${row.order_number} (${PAYMENT_LABELS[row.payment_method] ?? row.payment_method}): ${row.reason}`,
      refund: {
        state: row.state, error: row.last_error,
        account: account && { bankName: bankName(account.bankBin), accountNumber: account.accountNumber, accountName: account.accountName },
      },
    };
  });
}

/** Các khoản vừa hoàn xong, mới nhất trước. */
export async function recentRefunds(db: Queryable, limit = 20): Promise<RefundDto[]> {
  const { rows } = await db.query<RefundRow & { resolved_at: Date }>(`
    SELECT * FROM payment.refunds WHERE resolved_at IS NOT NULL ORDER BY resolved_at DESC LIMIT $1`, [limit]);
  return rows.map(row => ({
    id: row.id, orderNumber: row.order_number, amount: Number(row.amount), automatic: row.resolved_by === AUTOMATIC,
    reference: row.provider_ref, refundedAt: row.resolved_at.toISOString(),
  }));
}
