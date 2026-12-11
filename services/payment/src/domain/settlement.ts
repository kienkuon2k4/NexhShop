import { randomUUID } from 'node:crypto';
import {
  ORDER_DELIVERED, ORDER_RETURN_APPROVED, commissionFee, orderDeliveredPayloadSchema, orderReturnApprovedPayloadSchema,
  type LedgerEntryDto, type LedgerKind, type PayoutDto, type PayoutStatus, type SellerBalanceDto, type UserDto,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError, notFound } from '@nextshop/platform/http';
import type { EventHandler } from '@nextshop/platform/messaging';

type Entry = {
  sellerId: string; shopName: string; kind: LedgerKind; ref: string; orderId: string; orderNumber: string;
  amount: number; paymentMethod: string; availableAt: Date;
};

async function record(client: Queryable, entry: Entry) {
  await client.query(`
    INSERT INTO payment.ledger (id, seller_id, shop_name, kind, ref, order_id, order_number, amount, payment_method, available_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (kind, ref) DO NOTHING`,
  [randomUUID(), entry.sellerId, entry.shopName, entry.kind, entry.ref, entry.orderId, entry.orderNumber, entry.amount,
    entry.paymentMethod, entry.availableAt]);
}

/**
 * Ghi sổ theo sự kiện của ordering. Doanh thu đơn rút được sau `holdDays` ngày kể từ khi giao (thời hạn trả hàng);
 * khoản trừ do trả hàng có hiệu lực ngay. Sự kiện cũ không kèm số tiền thì bỏ qua.
 */
export function settlementHandlers(holdDays: number): Record<string, EventHandler> {
  return {
    [ORDER_DELIVERED]: async (event, client) => {
      const { orderId, settlement } = orderDeliveredPayloadSchema.parse(event.payload);
      if (!settlement) return;
      const base = {
        sellerId: settlement.sellerId, shopName: settlement.shopName, ref: orderId, orderId,
        orderNumber: settlement.orderNumber, paymentMethod: settlement.paymentMethod,
        availableAt: new Date(Date.parse(settlement.deliveredAt) + holdDays * 86_400_000),
      };
      await record(client, { ...base, kind: 'SALE', amount: settlement.total });
      const fee = commissionFee(settlement.subtotal, settlement.commissionRate);
      if (fee > 0) await record(client, { ...base, kind: 'COMMISSION', amount: -fee });
    },
    [ORDER_RETURN_APPROVED]: async (event, client) => {
      const { orderId, returnId, refund } = orderReturnApprovedPayloadSchema.parse(event.payload);
      if (!refund) return;
      // Lấy thông tin đơn từ khoản doanh thu đã ghi (trả hàng chỉ có sau khi giao).
      const { rows: [sale] } = await client.query<{ shop_name: string; order_number: string; payment_method: string }>(
        `SELECT shop_name, order_number, payment_method FROM payment.ledger WHERE kind = 'SALE' AND ref = $1`, [orderId]);
      const base = {
        sellerId: refund.sellerId, shopName: sale?.shop_name ?? '', ref: returnId, orderId,
        orderNumber: sale?.order_number ?? orderId, paymentMethod: sale?.payment_method ?? '', availableAt: new Date(),
      };
      if (refund.amount > 0) await record(client, { ...base, kind: 'REFUND', amount: -refund.amount });
      const fee = commissionFee(refund.goodsAmount ?? refund.amount, refund.commissionRate);
      if (fee > 0) await record(client, { ...base, kind: 'COMMISSION_REFUND', amount: fee });
    },
  };
}

type EntryRow = {
  id: string; kind: LedgerKind; order_id: string; order_number: string; amount: string; payment_method: string;
  available_at: Date; payout_id: string | null; created_at: Date;
};
type PayoutRow = {
  id: string; seller_id: string; amount: string; status: PayoutStatus; bank_reference: string | null;
  created_at: Date; paid_at: Date | null; shop_name: string | null;
};
type BalanceRow = {
  seller_id: string; shop_name: string; pending: string; available: string; in_payout: string; paid_out: string;
};

const toEntry = (row: EntryRow): LedgerEntryDto => ({
  id: row.id, kind: row.kind, orderId: row.order_id, orderNumber: row.order_number, amount: Number(row.amount),
  paymentMethod: row.payment_method, availableAt: row.available_at.toISOString(), payoutId: row.payout_id,
  createdAt: row.created_at.toISOString(),
});

const toPayout = (row: PayoutRow): PayoutDto => ({
  id: row.id, sellerId: row.seller_id, shopName: row.shop_name ?? '', amount: Number(row.amount), status: row.status,
  bankReference: row.bank_reference, createdAt: row.created_at.toISOString(), paidAt: row.paid_at?.toISOString() ?? null,
});

const toBalance = (row: BalanceRow): SellerBalanceDto => ({
  sellerId: row.seller_id, shopName: row.shop_name, pending: Number(row.pending), available: Number(row.available),
  inPayout: Number(row.in_payout), paidOut: Number(row.paid_out),
});

const BALANCES = `
  SELECT l.seller_id, max(l.shop_name) AS shop_name,
    coalesce(sum(l.amount) FILTER (WHERE l.payout_id IS NULL AND l.available_at > $1), 0) AS pending,
    coalesce(sum(l.amount) FILTER (WHERE l.payout_id IS NULL AND l.available_at <= $1), 0) AS available,
    coalesce(sum(l.amount) FILTER (WHERE p.status = 'PENDING'), 0) AS in_payout,
    coalesce(sum(l.amount) FILTER (WHERE p.status = 'PAID'), 0) AS paid_out
  FROM payment.ledger l LEFT JOIN payment.payouts p ON p.id = l.payout_id`;

const PAYOUTS = `
  SELECT p.*, (SELECT max(shop_name) FROM payment.ledger WHERE seller_id = p.seller_id) AS shop_name
  FROM payment.payouts p`;

/** Số dư, các khoản gần đây và lệnh chi của một shop. */
export async function sellerStatement(db: Queryable, sellerId: string, now = new Date()) {
  const { rows: [balance] } = await db.query<BalanceRow>(`${BALANCES} WHERE l.seller_id = $2 GROUP BY l.seller_id`, [now, sellerId]);
  const { rows: entries } = await db.query<EntryRow>(`
    SELECT * FROM payment.ledger WHERE seller_id = $1 ORDER BY created_at DESC, kind LIMIT 100`, [sellerId]);
  const { rows: payouts } = await db.query<PayoutRow>(`${PAYOUTS} WHERE p.seller_id = $1 ORDER BY p.created_at DESC LIMIT 50`, [sellerId]);
  return {
    balance: balance ? toBalance(balance) : { sellerId, shopName: '', pending: 0, available: 0, inPayout: 0, paidOut: 0 },
    entries: entries.map(toEntry),
    payouts: payouts.map(toPayout),
  };
}

/** Số dư mọi shop và các lệnh chi gần đây (quản trị viên). */
export async function adminOverview(db: Queryable, now = new Date()) {
  const { rows: balances } = await db.query<BalanceRow>(`${BALANCES} GROUP BY l.seller_id ORDER BY available DESC`, [now]);
  const { rows: payouts } = await db.query<PayoutRow>(`${PAYOUTS} ORDER BY (p.status = 'PENDING') DESC, p.created_at DESC LIMIT 100`);
  return { balances: balances.map(toBalance), payouts: payouts.map(toPayout) };
}

/** Lập lệnh chi toàn bộ số dư rút được của shop (các khoản được gắn vào lệnh, không chi trùng). */
export async function createPayout(db: Db, admin: UserDto, sellerId: string, now = new Date()) {
  return withTransaction(db, async client => {
    const { rows } = await client.query<{ id: string; amount: string }>(`
      SELECT id, amount FROM payment.ledger
      WHERE seller_id = $1 AND payout_id IS NULL AND available_at <= $2 FOR UPDATE`, [sellerId, now]);
    const amount = rows.reduce((sum, row) => sum + Number(row.amount), 0);
    if (amount <= 0) throw new AppError(409, 'NOTHING_TO_PAY', 'Shop chưa có số dư rút được.');
    const id = randomUUID();
    try {
      await client.query(`
        INSERT INTO payment.payouts (id, seller_id, amount, status, created_by) VALUES ($1, $2, $3, 'PENDING', $4)`,
      [id, sellerId, amount, admin.id]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new AppError(409, 'PAYOUT_PENDING', 'Shop đang có lệnh chi chờ chuyển khoản.');
      }
      throw error;
    }
    await client.query(`UPDATE payment.ledger SET payout_id = $1 WHERE id = ANY($2)`, [id, rows.map(row => row.id)]);
    const { rows: [payout] } = await client.query<PayoutRow>(`${PAYOUTS} WHERE p.id = $1`, [id]);
    return toPayout(payout);
  });
}

/** Đã chuyển khoản cho shop (ghi mã giao dịch), hoặc hủy lệnh (các khoản trở lại số dư rút được). */
export async function settlePayout(db: Db, admin: UserDto, id: string, action: { paid: string } | { cancel: true }) {
  return withTransaction(db, async client => {
    const { rows: [payout] } = await client.query<PayoutRow>(`SELECT * FROM payment.payouts WHERE id = $1 FOR UPDATE`, [id]);
    if (!payout) throw notFound('lệnh chi');
    if (payout.status !== 'PENDING') throw new AppError(409, 'PAYOUT_SETTLED', 'Lệnh chi này đã được xử lý.');
    if ('paid' in action) {
      await client.query(`
        UPDATE payment.payouts SET status = 'PAID', bank_reference = $2, paid_at = now(), paid_by = $3 WHERE id = $1`,
      [id, action.paid, admin.id]);
    } else {
      await client.query(`UPDATE payment.payouts SET status = 'CANCELLED', paid_by = $2 WHERE id = $1`, [id, admin.id]);
      await client.query(`UPDATE payment.ledger SET payout_id = NULL WHERE payout_id = $1`, [id]);
    }
    const { rows: [updated] } = await client.query<PayoutRow>(`${PAYOUTS} WHERE p.id = $1`, [id]);
    return toPayout(updated);
  });
}
