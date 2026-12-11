import { randomUUID } from 'node:crypto';
import {
  ORDER_REFUNDED,
  PAYMENT_SUCCEEDED,
  type OrderRefundRequiredPayload,
  type OrderRefundedPayload,
  type PaymentDto,
  type PaymentIssueDto,
  type PaymentRequestedPayload,
  type PaymentStatus,
  type PaymentSucceededPayload,
  type UserDto,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError, notFound } from '@nextshop/platform/http';
import { enqueueEvent } from '@nextshop/platform/messaging';
import type { Provider } from '../clients/provider.ts';

export const PRODUCER = 'payment';

type IntentRow = {
  checkout_id: string; order_code: string; buyer_id: string; amount: string; amount_received: string;
  amount_reported: string; amount_paid: string; status: PaymentStatus; provider: string; description: string;
  order_numbers: string[]; bank_bin: string; account_number: string; account_name: string; qr_code: string;
  checkout_url: string | null; payment_link_id: string | null; due_at: Date; paid_at: Date | null;
  refund_reason: string | null; resolved_at: Date | null; created_at: Date;
};

export function toPaymentDto(row: IntentRow, publicUrl: string): PaymentDto {
  return {
    checkoutId: row.checkout_id,
    status: row.status,
    amount: Number(row.amount),
    amountPaid: Number(row.amount_paid),
    description: row.description,
    bankBin: row.bank_bin,
    accountNumber: row.account_number,
    accountName: row.account_name,
    checkoutUrl: row.checkout_url,
    qrImageUrl: `${publicUrl}/checkouts/${row.checkout_id}/qr.svg`,
    sandbox: row.provider === 'sandbox',
    dueAt: row.due_at.toISOString(),
    paidAt: row.paid_at?.toISOString() ?? null,
  };
}

/**
 * Tạo yêu cầu thu tiền khi ordering báo lần đặt hàng VietQR chờ thanh toán (một lần cho mỗi lần đặt hàng).
 * Nội dung chuyển khoản `NS<mã>` ngắn (≤9 ký tự) để ngân hàng nào cũng giữ nguyên, khớp tự động khi tiền về.
 */
export async function createIntent(client: Queryable, request: PaymentRequestedPayload, provider: Provider) {
  const existing = await client.query(`SELECT 1 FROM payment.intents WHERE checkout_id = $1`, [request.checkoutId]);
  if (existing.rowCount) return;
  const { rows: [{ code }] } = await client.query<{ code: string }>(`SELECT nextval('payment.order_code_seq') AS code`);
  const orderCode = Number(code);
  const description = `NS${orderCode}`;
  const dueAt = new Date(request.dueAt);
  const link = await provider.createLink({ orderCode, amount: request.amount, description, dueAt });
  await client.query(`
    INSERT INTO payment.intents (checkout_id, order_code, buyer_id, amount, status, provider, description, order_numbers,
      bank_bin, account_number, account_name, qr_code, checkout_url, payment_link_id, due_at)
    VALUES ($1, $2, $3, $4, 'PENDING', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
  [request.checkoutId, orderCode, request.buyerId, request.amount, provider.name, description, request.orderNumbers,
    link.bankBin, link.accountNumber, link.accountName, link.qrCode, link.checkoutUrl, link.paymentLinkId, dueAt]);
}

export async function findIntent(db: Queryable, checkoutId: string) {
  const { rows } = await db.query<IntentRow>(`SELECT * FROM payment.intents WHERE checkout_id = $1`, [checkoutId]);
  return rows[0] ?? null;
}

/** Yêu cầu thu tiền của người mua (404 nếu không phải của họ hoặc chưa tạo xong: web hỏi lại sau). */
export async function intentForBuyer(db: Queryable, buyer: UserDto, checkoutId: string) {
  const intent = await findIntent(db, checkoutId);
  if (!intent || intent.buyer_id !== buyer.id) throw notFound('thông tin thanh toán');
  return intent;
}

export type BankTransaction = {
  provider: string;
  reference: string;
  orderCode: number | null;
  amount: number;
  description: string;
  occurredAt: Date;
  raw: object;
};

export type RecordResult = { duplicate: boolean; outcome?: 'APPLIED' | 'UNMATCHED' | 'LATE' | 'EXTRA'; checkoutId?: string };

/** Khớp giao dịch với yêu cầu: theo mã đơn của cổng, không có thì tìm `NS<mã>` trong nội dung chuyển khoản. */
function orderCodeOf(transaction: BankTransaction) {
  if (transaction.orderCode !== null) return transaction.orderCode;
  const match = /NS(\d{6,9})/i.exec(transaction.description.replace(/\s+/g, ''));
  return match ? Number(match[1]) : null;
}

async function markPaid(client: Queryable, intent: IntentRow, amountPaid: number, reference: string, paidAt: Date) {
  await client.query(`
    UPDATE payment.intents SET status = 'PAID', paid_at = $2, updated_at = now() WHERE checkout_id = $1`,
  [intent.checkout_id, paidAt]);
  const payload: PaymentSucceededPayload = {
    checkoutId: intent.checkout_id, amount: amountPaid, provider: intent.provider, reference, paidAt: paidAt.toISOString(),
  };
  await enqueueEvent(client, { producer: PRODUCER, type: PAYMENT_SUCCEEDED, correlationId: intent.checkout_id, payload });
}

/**
 * Ghi một giao dịch ngân hàng báo có (webhook). Idempotent theo (cổng, mã giao dịch): cổng gửi lại thì bỏ qua.
 * - Khớp yêu cầu đang chờ, chuyển trước hạn: cộng vào số đã nhận; đủ tiền thì PAID và báo ordering (payment.succeeded).
 * - Chuyển sau hạn, hoặc yêu cầu đã hết hạn/hủy: LATE, yêu cầu chuyển sang cần hoàn tiền.
 * - Yêu cầu đã đủ tiền: EXTRA (chuyển thừa), trừ khi đối soát đã tính khoản này (số cổng báo).
 * - Không khớp yêu cầu nào: UNMATCHED.
 */
export async function recordTransaction(db: Db, transaction: BankTransaction): Promise<RecordResult> {
  return withTransaction(db, async client => {
    const id = randomUUID();
    const inserted = await client.query(`
      INSERT INTO payment.transactions (id, provider, reference, order_code, amount, description, outcome, occurred_at, raw)
      VALUES ($1, $2, $3, $4, $5, $6, 'UNMATCHED', $7, $8) ON CONFLICT (provider, reference) DO NOTHING`,
    [id, transaction.provider, transaction.reference, transaction.orderCode, transaction.amount, transaction.description,
      transaction.occurredAt, transaction.raw]);
    if (!inserted.rowCount) return { duplicate: true };

    const orderCode = orderCodeOf(transaction);
    const { rows: [intent] } = orderCode === null ? { rows: [] as IntentRow[] } : await client.query<IntentRow>(
      `SELECT * FROM payment.intents WHERE order_code = $1 FOR UPDATE`, [orderCode]);
    if (!intent) return { duplicate: false, outcome: 'UNMATCHED' };

    const received = Number(intent.amount_received) + transaction.amount;
    const paid = Math.max(received, Number(intent.amount_reported));
    let outcome: 'APPLIED' | 'LATE' | 'EXTRA';
    if (intent.status === 'PENDING' && transaction.occurredAt <= intent.due_at) {
      outcome = 'APPLIED';
      if (paid >= Number(intent.amount)) await markPaid(client, intent, paid, transaction.reference, transaction.occurredAt);
    } else if (intent.status === 'PAID') {
      outcome = received <= Number(intent.amount_reported) ? 'APPLIED' : 'EXTRA';
    } else {
      outcome = 'LATE';
      await client.query(`
        UPDATE payment.intents SET status = 'REFUND_REQUIRED', updated_at = now(),
          refund_reason = coalesce(refund_reason, 'Nhận tiền sau hạn thanh toán, đơn hàng đã hủy.') WHERE checkout_id = $1`,
      [intent.checkout_id]);
    }
    await client.query(`
      UPDATE payment.intents SET amount_received = $2, amount_paid = $3, updated_at = now() WHERE checkout_id = $1`,
    [intent.checkout_id, received, paid]);
    await client.query(`UPDATE payment.transactions SET outcome = $2, checkout_id = $3 WHERE id = $1`,
      [id, outcome, intent.checkout_id]);
    return { duplicate: false, outcome, checkoutId: intent.checkout_id };
  });
}

/** Ordering báo tiền về khi đơn đã hủy: yêu cầu cần hoàn tiền thủ công. */
export async function markRefundRequired(client: Queryable, checkoutId: string, reason: string) {
  await client.query(`
    UPDATE payment.intents SET status = 'REFUND_REQUIRED', refund_reason = $2, updated_at = now()
    WHERE checkout_id = $1 AND status <> 'REFUND_REQUIRED'`, [checkoutId, reason]);
}

/** Ordering báo đơn đã thanh toán bị hủy, hoặc trả hàng được duyệt: thêm khoản cần hoàn (nhận lặp thì bỏ qua). */
export async function addRefund(client: Queryable, refund: OrderRefundRequiredPayload) {
  await client.query(`
    INSERT INTO payment.refunds (order_id, checkout_id, order_number, buyer_id, payment_method, amount, reason, return_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT ((coalesce(return_id, order_id))) DO NOTHING`,
  [refund.orderId, refund.checkoutId, refund.orderNumber, refund.buyerId, refund.paymentMethod, refund.amount, refund.reason,
    refund.returnId ?? null]);
}

/** Đối soát: cổng báo đã nhận `reported` cho yêu cầu (lỡ webhook). Đủ tiền thì PAID như khi nhận webhook. */
export async function applyReported(db: Db, checkoutId: string, reported: number, now = new Date()) {
  return withTransaction(db, async client => {
    const { rows: [intent] } = await client.query<IntentRow>(
      `SELECT * FROM payment.intents WHERE checkout_id = $1 FOR UPDATE`, [checkoutId]);
    if (!intent || intent.status !== 'PENDING' || reported <= Number(intent.amount_reported)) return false;
    const paid = Math.max(Number(intent.amount_received), reported);
    await client.query(`
      UPDATE payment.intents SET amount_reported = $2, amount_paid = $3, updated_at = now() WHERE checkout_id = $1`,
    [checkoutId, reported, paid]);
    if (paid < Number(intent.amount)) return false;
    await markPaid(client, intent, paid, `reconcile:${intent.order_code}`, now);
    return true;
  });
}

/** Yêu cầu còn chờ, tạo đã lâu (đối soát hỏi lại cổng), tối đa `limit`. */
export async function pendingForReconcile(db: Queryable, olderThan: Date, limit = 20) {
  const { rows } = await db.query<IntentRow>(`
    SELECT * FROM payment.intents WHERE status = 'PENDING' AND created_at <= $1 ORDER BY updated_at LIMIT $2`,
  [olderThan, limit]);
  return rows;
}

/**
 * Hết hạn các yêu cầu quá hạn (thêm `graceMs` cho giao dịch ngân hàng báo chậm). Trả về các yêu cầu vừa hết hạn
 * để nơi gọi hủy link ở cổng.
 */
export async function expireDue(db: Queryable, now = new Date(), graceMs = 120_000) {
  const { rows } = await db.query<IntentRow>(`
    UPDATE payment.intents SET status = 'EXPIRED', updated_at = now()
    WHERE status = 'PENDING' AND due_at <= $1 RETURNING *`, [new Date(now.getTime() - graceMs)]);
  return rows;
}

const PAYMENT_LABELS: Record<string, string> = { COD: 'COD', VIETQR: 'VietQR', CARD: 'thẻ' };

/** Các khoản quản trị viên cần xử lý: chuyển không khớp, thiếu, thừa, muộn, cần hoàn tiền. */
export async function listIssues(db: Queryable): Promise<PaymentIssueDto[]> {
  const { rows: transactions } = await db.query<{
    id: string; outcome: string; checkout_id: string | null; amount: string; reference: string; description: string; occurred_at: Date;
  }>(`
    SELECT * FROM payment.transactions
    WHERE outcome IN ('UNMATCHED', 'EXTRA') AND resolved_at IS NULL ORDER BY occurred_at DESC LIMIT 200`);
  const { rows: intents } = await db.query<IntentRow>(`
    SELECT * FROM payment.intents WHERE resolved_at IS NULL AND (status = 'REFUND_REQUIRED'
      OR (status = 'EXPIRED' AND amount_paid > 0) OR (status = 'PAID' AND amount_paid > amount))
    ORDER BY updated_at DESC LIMIT 200`);
  const { rows: refunds } = await db.query<{
    order_id: string; return_id: string | null; checkout_id: string; order_number: string; payment_method: string; amount: string;
    reason: string; created_at: Date;
  }>(`SELECT * FROM payment.refunds WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 200`);
  return [
    ...refunds.map(row => ({
      id: `refund:${row.return_id ?? row.order_id}`, kind: 'REFUND_REQUIRED' as const, checkoutId: row.checkout_id, amount: Number(row.amount),
      reference: null, occurredAt: row.created_at.toISOString(),
      description: `Đơn ${row.order_number} (${PAYMENT_LABELS[row.payment_method] ?? row.payment_method}): ${row.reason}`,
    })),
    ...transactions.map(row => ({
      id: `txn:${row.id}`, kind: row.outcome === 'EXTRA' ? 'OVERPAID' as const : 'UNMATCHED' as const,
      checkoutId: row.checkout_id, amount: Number(row.amount), reference: row.reference, description: row.description,
      occurredAt: row.occurred_at.toISOString(),
    })),
    ...intents.map(row => ({
      id: `intent:${row.checkout_id}`,
      kind: row.status === 'REFUND_REQUIRED' ? 'REFUND_REQUIRED' as const
        : row.status === 'EXPIRED' ? 'UNDERPAID' as const : 'OVERPAID' as const,
      checkoutId: row.checkout_id,
      amount: Number(row.amount_paid),
      reference: null,
      description: row.status === 'REFUND_REQUIRED' ? row.refund_reason ?? ''
        : `${row.description}: cần ${Number(row.amount)}₫, đã nhận ${Number(row.amount_paid)}₫ (${row.order_numbers.join(', ')})`,
      occurredAt: row.created_at.toISOString(),
    })),
  ];
}

/** Quản trị viên đánh dấu đã xử lý (đã hoàn tiền, đã đối chiếu thủ công). */
export async function resolveIssue(db: Db, admin: UserDto, issueId: string) {
  const [kind, id] = issueId.split(':', 2);
  if (kind === 'refund' && id) return resolveRefund(db, admin, id);
  const result = kind === 'txn' && /^[0-9a-f-]{36}$/.test(id ?? '')
    ? await db.query(`UPDATE payment.transactions SET resolved_at = now(), resolved_by = $2 WHERE id = $1 AND resolved_at IS NULL`,
      [id, admin.id])
    : kind === 'intent' && /^[0-9a-f-]{36}$/.test(id ?? '')
      ? await db.query(`UPDATE payment.intents SET resolved_at = now(), resolved_by = $2 WHERE checkout_id = $1 AND resolved_at IS NULL`,
        [id, admin.id])
      : null;
  if (!result?.rowCount) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khoản cần xử lý (hoặc đã xử lý).');
}

/** Đã hoàn tiền cho đơn bị hủy hoặc yêu cầu trả hàng (`ref` là mã của nó): báo ordering để người mua thấy trên đơn. */
async function resolveRefund(db: Db, admin: UserDto, ref: string) {
  await withTransaction(db, async client => {
    const { rows: [refund] } = await client.query<{ order_id: string; return_id: string | null; checkout_id: string; resolved_at: Date }>(`
      UPDATE payment.refunds SET resolved_at = now(), resolved_by = $2 WHERE coalesce(return_id, order_id) = $1 AND resolved_at IS NULL
      RETURNING order_id, return_id, checkout_id, resolved_at`, [ref, admin.id]);
    if (!refund) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khoản cần xử lý (hoặc đã xử lý).');
    const payload: OrderRefundedPayload = {
      orderId: refund.order_id, ...(refund.return_id ? { returnId: refund.return_id } : {}), refundedAt: refund.resolved_at.toISOString(),
    };
    await enqueueEvent(client, { producer: PRODUCER, type: ORDER_REFUNDED, correlationId: refund.checkout_id, payload });
  });
}
