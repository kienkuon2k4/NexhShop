import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  CARRIERS,
  CHECKOUT_REQUESTED,
  DELIVERY_ESTIMATES,
  ORDER_CANCELLED,
  ORDER_DELIVERED,
  ORDER_REFUND_REQUIRED,
  ORDER_RETURN_APPROVED,
  ORDER_SHIPPED,
  ORDER_STATUS_CHANGED,
  ORDER_TRANSITIONS,
  PAYMENT_REFUND_REQUIRED,
  PAYMENT_REQUESTED,
  SHIPMENT_STAGE_LABELS,
  commissionFee,
  returnRefund,
  trackingUrl,
  type AddressDto,
  type Carrier,
  type CheckoutDto,
  type CheckoutStatus,
  type OrderActor,
  type OrderCancelledPayload,
  type OrderDto,
  type OrderEventDto,
  type OrderEventType,
  type OrderItemDto,
  type OrderRefundRequiredPayload,
  type OrderRefundedPayload,
  type OrderStatusChangedPayload,
  type PaymentMethod,
  type PaymentRefundRequiredPayload,
  type PaymentRequestedPayload,
  type PaymentSucceededPayload,
  type ReturnDto,
  type ShipmentInput,
  type ShipmentProgress,
  type ShipmentStage,
  type ShippingMethod,
  type ShopOrderStatus,
  type StockRejectedPayload,
  type StockReservedPayload,
  type UserDto,
  type checkoutRequestSchema,
  type createReturnRequestSchema,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError, notFound } from '@nextshop/platform/http';
import { enqueueEvent } from '@nextshop/platform/messaging';
import type { FlashGate } from '../domain/flash-gate.ts';

export const PRODUCER = 'ordering';

type OrderRow = {
  id: string;
  order_number: string;
  checkout_id: string;
  buyer_id: string;
  seller_id: string;
  shop_name: string;
  status: ShopOrderStatus;
  payment_method: PaymentMethod;
  shipping_method: ShippingMethod;
  shipping_address: AddressDto;
  note: string | null;
  subtotal: number;
  shipping_fee: number;
  discount: number;
  shipping_discount: number;
  total: number;
  voucher_code: string | null;
  commission_rate: string;
  delivery_estimate: string;
  payment_due_at: Date | null;
  paid_at: Date | null;
  refund_amount: string | null;
  refunded_at: Date | null;
  carrier: Carrier | null;
  tracking_code: string | null;
  shipping_stage: ShipmentStage | null;
  shipping_next_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type CheckoutRow = {
  id: string;
  buyer_id: string;
  status: CheckoutStatus;
  payment_method: PaymentMethod;
  shipping_method: ShippingMethod;
  shipping_address: AddressDto;
  note: string | null;
  error: CheckoutDto['error'];
  created_at: Date;
};

export const STATUS_LABELS: Record<ShopOrderStatus, string> = {
  AWAITING_PAYMENT: 'Chờ thanh toán',
  PENDING: 'Chờ xác nhận',
  PACKING: 'Đang đóng gói',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

const STATUS_EVENT_LABELS: Record<ShopOrderStatus, string> = {
  AWAITING_PAYMENT: 'Đặt hàng thành công, chờ thanh toán',
  PENDING: 'Đặt hàng thành công',
  PACKING: 'Shop đang đóng gói',
  SHIPPED: 'Đã bàn giao đơn vị vận chuyển',
  DELIVERED: 'Giao hàng thành công',
  CANCELLED: 'Đơn hàng đã bị hủy',
};

/** Đơn trả trước phải thanh toán xong mới đến tay shop; COD vào hàng chờ xác nhận ngay. */
const PREPAID: readonly PaymentMethod[] = ['VIETQR', 'CARD'];

// ---------- Đọc ----------

/** Nạp đơn kèm dòng hàng, nhật ký và yêu cầu trả hàng (mỗi loại một truy vấn). */
async function loadOrders(q: Queryable, where: string, params: unknown[], limit = 200): Promise<OrderDto[]> {
  const { rows } = await q.query<OrderRow>(
    `SELECT * FROM ordering.orders WHERE ${where} ORDER BY created_at DESC, order_number DESC LIMIT ${limit}`, params);
  if (!rows.length) return [];
  const ids = rows.map(row => row.id);

  const items = await q.query<{
    order_id: string; product_id: string; title: string; image: string | null; variant: string | null;
    unit_price: number; quantity: number; product: Record<string, unknown>;
  }>(`SELECT * FROM ordering.order_items WHERE order_id = ANY($1) ORDER BY order_id, line_no`, [ids]);
  const events = await q.query<{
    id: number; order_id: string; type: OrderEventType; label: string; actor: OrderActor;
    status: ShopOrderStatus | null; note: string | null; at: Date;
  }>(`SELECT * FROM ordering.order_events WHERE order_id = ANY($1) ORDER BY id`, [ids]);
  const returns = await q.query<{
    id: string; order_id: string; status: ReturnDto['status']; reason: string; note: string | null;
    refund_amount: number; refunded_at: Date | null; seller_note: string | null; requested_at: Date; resolved_at: Date | null;
  }>(`SELECT * FROM ordering.returns WHERE order_id = ANY($1) ORDER BY requested_at`, [ids]);
  const returnItems = await q.query<{
    return_id: string; product_id: string; title: string; image: string | null; variant: string | null;
    quantity: number; unit_price: number;
  }>(`SELECT * FROM ordering.return_items WHERE return_id = ANY($1) ORDER BY product_id, variant`,
    [returns.rows.map(r => r.id)]);

  const group = <T, K extends keyof T>(list: T[], key: K) => {
    const map = new Map<T[K], T[]>();
    for (const entry of list) map.set(entry[key], [...(map.get(entry[key]) ?? []), entry]);
    return map;
  };
  const itemsByOrder = group(items.rows, 'order_id');
  const eventsByOrder = group(events.rows, 'order_id');
  const returnsByOrder = group(returns.rows, 'order_id');
  const itemsByReturn = group(returnItems.rows, 'return_id');

  return rows.map(row => ({
    id: row.id,
    orderNumber: row.order_number,
    checkoutId: row.checkout_id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    shopName: row.shop_name,
    status: row.status,
    paymentMethod: row.payment_method,
    shippingMethod: row.shipping_method,
    shippingAddress: row.shipping_address,
    note: row.note,
    subtotal: Number(row.subtotal),
    shippingFee: Number(row.shipping_fee),
    discount: Number(row.discount),
    shippingDiscount: Number(row.shipping_discount),
    total: Number(row.total),
    voucherCode: row.voucher_code,
    commissionRate: Number(row.commission_rate),
    commissionFee: commissionFee(Number(row.subtotal), Number(row.commission_rate)),
    deliveryEstimate: row.delivery_estimate,
    paymentDueAt: row.status === 'AWAITING_PAYMENT' ? row.payment_due_at?.toISOString() ?? null : null,
    paidAt: row.paid_at?.toISOString() ?? null,
    refund: row.refund_amount === null ? null
      : { amount: Number(row.refund_amount), refundedAt: row.refunded_at?.toISOString() ?? null },
    shipment: row.carrier && row.shipping_stage && {
      carrier: row.carrier, trackingCode: row.tracking_code, stage: row.shipping_stage,
      automatic: row.status === 'SHIPPED' && row.shipping_next_at !== null,
    },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    items: (itemsByOrder.get(row.id) ?? []).map((item): OrderItemDto => ({
      productId: item.product_id,
      title: item.title,
      image: item.image,
      variant: item.variant,
      unitPrice: Number(item.unit_price),
      quantity: item.quantity,
      product: item.product,
    })),
    events: (eventsByOrder.get(row.id) ?? []).map((event): OrderEventDto => ({
      id: String(event.id),
      orderId: event.order_id,
      type: event.type,
      label: event.label,
      actor: event.actor,
      status: event.status,
      note: event.note,
      at: event.at.toISOString(),
    })),
    returns: (returnsByOrder.get(row.id) ?? []).map((ret): ReturnDto => ({
      id: ret.id,
      orderId: row.id,
      orderNumber: row.order_number,
      customerName: row.shipping_address.receiverName,
      items: (itemsByReturn.get(ret.id) ?? []).map(item => ({
        productId: item.product_id,
        title: item.title,
        image: item.image,
        variant: item.variant,
        quantity: item.quantity,
        unitPrice: Number(item.unit_price),
      })),
      reason: ret.reason,
      note: ret.note,
      refundAmount: Number(ret.refund_amount),
      refundedAt: ret.refunded_at?.toISOString() ?? null,
      status: ret.status,
      requestedAt: ret.requested_at.toISOString(),
      resolvedAt: ret.resolved_at?.toISOString() ?? null,
      sellerNote: ret.seller_note,
    })),
  }));
}

async function loadOrder(q: Queryable, id: string) {
  const [order] = await loadOrders(q, 'id = $1', [id]);
  if (!order) throw notFound('đơn hàng');
  return order;
}

export const listBuyerOrders = (db: Db, buyerId: string) => loadOrders(db, 'buyer_id = $1', [buyerId]);
// Đơn chưa thanh toán chưa đến tay shop.
export const listSellerOrders = (db: Db, sellerId: string) =>
  loadOrders(db, `seller_id = $1 AND status <> 'AWAITING_PAYMENT'`, [sellerId]);
export const listAllOrders = (db: Db) => loadOrders(db, 'true', [], 500);

/** Lần đặt hàng của người mua, kèm các đơn khi kho đã giữ hàng. */
export async function getCheckout(db: Queryable, buyerId: string, checkoutId: string): Promise<CheckoutDto> {
  const { rows: [row] } = await db.query<CheckoutRow>(
    `SELECT * FROM ordering.checkouts WHERE id = $1 AND buyer_id = $2`, [checkoutId, buyerId]);
  if (!row) throw notFound('lần đặt hàng');
  const orders = row.status === 'COMPLETED' ? (await loadOrders(db, 'checkout_id = $1', [checkoutId])).reverse() : [];
  return {
    id: row.id,
    status: row.status,
    paymentMethod: row.payment_method,
    error: row.error,
    orders,
    createdAt: row.created_at.toISOString(),
  };
}

// ---------- Ghi ----------

async function addEvent(client: Queryable, orderId: string, event: {
  type: OrderEventType; label: string; actor: OrderActor; actorId: string | null;
  status?: ShopOrderStatus; note?: string | null;
}) {
  await client.query(
    `INSERT INTO ordering.order_events (order_id, type, label, actor, actor_id, status, note) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [orderId, event.type, event.label, event.actor, event.actorId, event.status ?? null, event.note ?? null]);
  // Báo service notification (người mua và shop nhận thông báo), trong cùng transaction với thay đổi của đơn.
  const { rows: [order] } = await client.query<OrderRow>(`SELECT * FROM ordering.orders WHERE id = $1`, [orderId]);
  const items = await purchasedLines(client, orderId);
  const address = order.shipping_address;
  const payload: OrderStatusChangedPayload = {
    orderId, orderNumber: order.order_number, buyerId: order.buyer_id, sellerId: order.seller_id, shopName: order.shop_name,
    type: event.type, label: event.label, status: event.status ?? order.status, actor: event.actor, total: Number(order.total),
    note: event.note ?? null,
    order: {
      items: items.map(line => ({
        title: line.title, variant: line.variant, quantity: line.quantity, unitPrice: Number(line.unit_price),
      })),
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shipping_fee),
      discount: Number(order.discount) + Number(order.shipping_discount),
      paymentMethod: order.payment_method,
      shipTo: [address.receiverName, address.phone, address.addressLine, address.ward, address.district, address.city]
        .filter(Boolean).join(', '),
      paymentDueAt: order.status === 'AWAITING_PAYMENT' ? order.payment_due_at?.toISOString() ?? null : null,
      shipment: order.carrier && order.shipping_stage && {
        carrier: CARRIERS[order.carrier].label, trackingCode: order.tracking_code,
        trackUrl: trackingUrl(order.carrier, order.tracking_code), stage: order.shipping_stage,
      },
    },
  };
  await enqueueEvent(client, { producer: PRODUCER, type: ORDER_STATUS_CHANGED, correlationId: order.checkout_id, payload });
}

async function lockOrder(client: Queryable, id: string) {
  const { rows } = await client.query<OrderRow>(`SELECT * FROM ordering.orders WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

type PurchasedLine = {
  product_id: string; variant: string | null; title: string; image: string | null; quantity: number; unit_price: number;
};

/** Hàng đã mua của một đơn, gộp theo sản phẩm và phân loại (cùng phân loại trong một đơn luôn cùng giá). */
async function purchasedLines(client: Queryable, orderId: string) {
  const { rows } = await client.query<PurchasedLine>(`
    SELECT product_id, variant, min(title) AS title, min(image) AS image, sum(quantity)::int AS quantity,
      min(unit_price) AS unit_price
    FROM ordering.order_items WHERE order_id = $1 GROUP BY product_id, variant ORDER BY product_id, variant`, [orderId]);
  return rows;
}

const lineKey = (productId: string, variant: string | null | undefined) => JSON.stringify([productId, variant || null]);
const lineTitle = (line: Pick<PurchasedLine, 'title' | 'variant'>) =>
  (line.variant ? `${line.title} (${line.variant})` : line.title);

const actorOf = (user: UserDto): OrderActor => (user.role === 'ADMIN' ? 'SYSTEM' : 'SELLER');

type CheckoutInput = z.output<typeof checkoutRequestSchema>;

/**
 * Nhận yêu cầu đặt hàng (bước đầu của saga): ghi lần đặt hàng ở trạng thái PROCESSING và phát checkout.requested
 * trong cùng transaction. Kho (core) giữ hàng, tính giá rồi trả lời bằng sự kiện; đơn được tạo khi đó (xem events/saga.ts).
 * Kho đang tắt thì yêu cầu nằm chờ và được xử lý khi kho chạy lại.
 * Gửi lại cùng checkoutId trả về lần đặt hàng đã có, không tạo trùng.
 */
export async function requestCheckout(db: Db, buyer: UserDto, address: AddressDto, input: CheckoutInput,
  gate: FlashGate | null = null) {
  // Hết suất flash sale thì từ chối ngay, không đưa vào saga (kho vẫn kiểm lại suất khi giữ hàng).
  const taken = gate ? await gate.take(input.checkoutId, input.items) : { ok: true as const, held: false };
  if (!taken.ok) {
    throw new AppError(409, 'FLASH_SALE_SOLD_OUT', taken.remaining > 0
      ? `Sản phẩm flash sale trong giỏ chỉ còn ${taken.remaining} suất. Vui lòng giảm số lượng.`
      : 'Suất flash sale của một sản phẩm trong giỏ đã hết. Vui lòng tải lại để xem giá mới.',
    { productId: taken.productId, available: taken.remaining });
  }
  try {
    await insertCheckout(db, buyer, address, input);
  } catch (error) {
    if (taken.held) await gate!.release(input.checkoutId).catch(() => {});
    throw error;
  }
  return getCheckout(db, buyer.id, input.checkoutId);
}

async function insertCheckout(db: Db, buyer: UserDto, address: AddressDto, input: CheckoutInput) {
  await withTransaction(db, async client => {
    const claimed = await client.query(`
      INSERT INTO ordering.checkouts (id, buyer_id, status, payment_method, shipping_method, shipping_address, note, request)
      VALUES ($1, $2, 'PROCESSING', $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
    [input.checkoutId, buyer.id, input.paymentMethod, input.shippingMethod, address, input.note ?? null,
      { items: input.items, voucherCode: input.voucherCode ?? null, expectedTotal: input.expectedTotal ?? null }]);
    if (!claimed.rowCount) {
      const owner = await client.query<{ buyer_id: string }>(`SELECT buyer_id FROM ordering.checkouts WHERE id = $1`, [input.checkoutId]);
      if (owner.rows[0]?.buyer_id !== buyer.id) throw new AppError(409, 'CHECKOUT_CONFLICT', 'Mã đặt hàng đã được sử dụng.');
      return;
    }
    await enqueueEvent(client, {
      producer: PRODUCER,
      type: CHECKOUT_REQUESTED,
      correlationId: input.checkoutId,
      payload: {
        checkoutId: input.checkoutId,
        buyerId: buyer.id,
        items: input.items.map(item => ({
          productId: item.productId, quantity: item.quantity, ...(item.variant ? { variant: item.variant } : {}),
        })),
        ...(input.voucherCode ? { voucherCode: input.voucherCode } : {}),
        ...(input.expectedTotal !== undefined ? { expectedTotal: input.expectedTotal } : {}),
        requestedAt: new Date().toISOString(),
      },
    });
  });
}

/** Kho đã giữ hàng: tạo một đơn cho mỗi shop. Đơn trả trước chờ thanh toán đến paymentDueAt. */
export async function completeCheckout(client: Queryable, reserved: StockReservedPayload, paymentTimeoutMs: number, now = new Date()) {
  const { rows: [checkout] } = await client.query<CheckoutRow>(
    `SELECT * FROM ordering.checkouts WHERE id = $1 FOR UPDATE`, [reserved.checkoutId]);
  // Sự kiện lạ hoặc lần đặt hàng đã xử lý rồi: bỏ qua.
  if (!checkout || checkout.status !== 'PROCESSING') return;
  const prepaid = PREPAID.includes(checkout.payment_method);
  const status: ShopOrderStatus = prepaid ? 'AWAITING_PAYMENT' : 'PENDING';
  const paymentDueAt = prepaid ? new Date(now.getTime() + paymentTimeoutMs) : null;

  const orderNumbers: string[] = [];
  for (const shop of reserved.shops) {
    const id = `ord-${randomUUID()}`;
    const { rows: [{ seq }] } = await client.query<{ seq: number }>(`SELECT nextval('ordering.order_number_seq') AS seq`);
    await client.query(`
      INSERT INTO ordering.orders (id, order_number, checkout_id, buyer_id, seller_id, shop_name, status, payment_method,
        shipping_method, shipping_address, note, subtotal, shipping_fee, discount, shipping_discount, total, voucher_code,
        delivery_estimate, commission_rate, payment_due_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
    [id, `NX-${now.getFullYear()}-${String(seq).padStart(6, '0')}`, checkout.id, checkout.buyer_id, shop.sellerId,
      shop.shopName, status, checkout.payment_method, checkout.shipping_method, checkout.shipping_address, checkout.note,
      shop.subtotal, shop.shippingFee, shop.discount, shop.shippingDiscount, shop.total, shop.voucherCode,
      DELIVERY_ESTIMATES[checkout.shipping_method], reserved.commissionRate, paymentDueAt]);
    for (const [index, line] of shop.lines.entries()) {
      await client.query(`
        INSERT INTO ordering.order_items (order_id, line_no, product_id, title, image, variant, unit_price, quantity, product)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, index + 1, line.productId, line.title, line.image, line.variant, line.unitPrice, line.quantity, line.product]);
    }
    await addEvent(client, id, {
      type: 'CREATED', label: STATUS_EVENT_LABELS[status], actor: 'BUYER', actorId: checkout.buyer_id, status,
    });
    orderNumbers.push(`NX-${now.getFullYear()}-${String(seq).padStart(6, '0')}`);
  }
  await client.query(`UPDATE ordering.checkouts SET status = 'COMPLETED', updated_at = now() WHERE id = $1`, [checkout.id]);
  // VietQR: service payment tạo mã chuyển khoản cho cả lần đặt hàng và báo lại khi ngân hàng báo có.
  if (checkout.payment_method === 'VIETQR') {
    const payload: PaymentRequestedPayload = {
      checkoutId: checkout.id, buyerId: checkout.buyer_id, dueAt: paymentDueAt!.toISOString(), orderNumbers,
      amount: reserved.shops.reduce((sum, shop) => sum + shop.total, 0),
    };
    await enqueueEvent(client, { producer: PRODUCER, type: PAYMENT_REQUESTED, correlationId: checkout.id, payload });
  }
}

/**
 * Service payment báo đã nhận đủ tiền chuyển khoản: các đơn đang chờ thanh toán chuyển sang chờ shop xác nhận.
 * Đơn đã bị hủy (quá hạn đúng lúc người mua chuyển khoản) thì báo payment cần hoàn tiền.
 */
export async function applyPayment(client: Queryable, payment: PaymentSucceededPayload) {
  const { rows: orders } = await client.query<OrderRow>(
    `SELECT * FROM ordering.orders WHERE checkout_id = $1 ORDER BY id FOR UPDATE`, [payment.checkoutId]);
  if (!orders.length || orders.some(order => order.paid_at)) return;
  const awaiting = orders.filter(order => order.status === 'AWAITING_PAYMENT');
  if (!awaiting.length) {
    const payload: PaymentRefundRequiredPayload = {
      checkoutId: payment.checkoutId, reason: 'Đơn hàng đã hủy trước khi nhận được tiền chuyển khoản.',
    };
    await enqueueEvent(client, { producer: PRODUCER, type: PAYMENT_REFUND_REQUIRED, correlationId: payment.checkoutId, payload });
    return;
  }
  for (const order of awaiting) {
    await client.query(`
      UPDATE ordering.orders SET status = 'PENDING', paid_at = $2, payment_due_at = NULL, updated_at = now() WHERE id = $1`,
    [order.id, payment.paidAt]);
    await addEvent(client, order.id, {
      type: 'PAYMENT_SUCCEEDED', label: 'Thanh toán thành công, chờ shop xác nhận', actor: 'SYSTEM', actorId: null,
      status: 'PENDING', note: `VietQR: ${Number(order.total).toLocaleString('vi-VN')}₫ (mã giao dịch ${payment.reference})`,
    });
  }
  // Mã QR thu tiền của cả lần đặt hàng, kể cả đơn bị hủy trước khi người mua quét mã: hoàn lại phần đó.
  for (const order of orders) {
    if (order.status === 'CANCELLED') await requireRefund(client, order, 'Đơn đã hủy trước khi nhận được tiền chuyển khoản.');
  }
}

/** Kho từ chối (hết hàng, giá đổi, voucher...): không có đơn nào, người mua xem lý do. */
export async function rejectCheckout(client: Queryable, rejected: StockRejectedPayload) {
  await client.query(`
    UPDATE ordering.checkouts SET status = 'REJECTED', error = $2, updated_at = now() WHERE id = $1 AND status = 'PROCESSING'`,
  [rejected.checkoutId, { code: rejected.code, message: rejected.message, details: rejected.details }]);
}

/** Hủy một đơn đã khóa và báo kho trả lại phần đã giữ. */
async function cancelLocked(client: Queryable, order: OrderRow, by: {
  reason: OrderCancelledPayload['reason']; actor: OrderActor; actorId: string | null; label?: string; type?: OrderEventType;
  note?: string | null;
}) {
  await client.query(`UPDATE ordering.orders SET status = 'CANCELLED', updated_at = now() WHERE id = $1`, [order.id]);
  await addEvent(client, order.id, {
    type: by.type ?? 'STATUS_CHANGED', label: by.label ?? STATUS_EVENT_LABELS.CANCELLED, actor: by.actor,
    actorId: by.actorId, status: 'CANCELLED', note: by.note,
  });
  await enqueueEvent(client, {
    producer: PRODUCER, type: ORDER_CANCELLED, correlationId: order.checkout_id,
    payload: { orderId: order.id, checkoutId: order.checkout_id, sellerId: order.seller_id, reason: by.reason },
  });
  // Đơn trả trước đã thanh toán: tiền đang ở sàn, phải hoàn cho người mua.
  if (order.paid_at) {
    const who = by.actor === 'BUYER' ? 'Người mua' : by.actor === 'SELLER' ? 'Shop' : 'Hệ thống';
    await requireRefund(client, order, `${who} hủy đơn đã thanh toán.`);
  }
}

/** Ghi nhận phải hoàn toàn bộ tiền của đơn cho người mua và giao việc cho service payment. */
async function requireRefund(client: Queryable, order: OrderRow, reason: string) {
  const amount = Number(order.total);
  if (amount <= 0) return;
  await client.query(`UPDATE ordering.orders SET refund_amount = $2, updated_at = now() WHERE id = $1`, [order.id, amount]);
  await addEvent(client, order.id, {
    type: 'REFUND_REQUIRED', label: 'Chờ hoàn tiền cho người mua', actor: 'SYSTEM', actorId: null, note: `${amount.toLocaleString('vi-VN')}₫`,
  });
  await emitRefund(client, order, { amount, reason });
}

/** Giao service payment việc hoàn tiền cho người mua. */
async function emitRefund(client: Queryable, order: OrderRow, refund: { amount: number; reason: string; returnId?: string }) {
  const payload: OrderRefundRequiredPayload = {
    orderId: order.id, checkoutId: order.checkout_id, orderNumber: order.order_number, buyerId: order.buyer_id,
    paymentMethod: order.payment_method, ...refund,
  };
  await enqueueEvent(client, { producer: PRODUCER, type: ORDER_REFUND_REQUIRED, correlationId: order.checkout_id, payload });
}

/** Service payment báo quản trị viên đã hoàn tiền cho đơn bị hủy hoặc yêu cầu trả hàng. */
export async function recordRefund(client: Queryable, { orderId, returnId, refundedAt }: OrderRefundedPayload) {
  const { rows: [done] } = returnId
    ? await client.query<{ refund_amount: string }>(`
      UPDATE ordering.returns SET refunded_at = $3 WHERE id = $2 AND order_id = $1 AND status = 'APPROVED' AND refunded_at IS NULL
      RETURNING refund_amount`, [orderId, returnId, refundedAt])
    : await client.query<{ refund_amount: string }>(`
      UPDATE ordering.orders SET refunded_at = $2, updated_at = now()
      WHERE id = $1 AND refund_amount IS NOT NULL AND refunded_at IS NULL RETURNING refund_amount`, [orderId, refundedAt]);
  if (!done) return;
  await addEvent(client, orderId, {
    type: 'REFUNDED', label: 'Đã hoàn tiền cho người mua', actor: 'SYSTEM', actorId: null,
    note: `${Number(done.refund_amount).toLocaleString('vi-VN')}₫`,
  });
}

/**
 * Đổi trạng thái đơn. Người bán xử lý đơn của shop mình; người mua chỉ hủy được đơn chưa được shop xác nhận và báo đã
 * nhận đơn đang giao. Hủy và bàn giao vận chuyển báo kho (trả lại hàng đã giữ / trừ hàng khỏi kho); giao thành công báo
 * core để mở đánh giá. Đơn đang giao chỉ hủy được khi giao không thành công và hàng đã về shop.
 */
export async function changeStatus(db: Db, actor: UserDto, orderId: string, next: ShopOrderStatus, options: {
  asBuyer?: boolean; note?: string; shipment?: ShipmentInput; sandbox?: ShippingSandbox | null;
} = {}) {
  await withTransaction(db, async client => {
    const order = await lockOrder(client, orderId);
    const owns = options.asBuyer ? order?.buyer_id === actor.id : actor.role === 'ADMIN' || order?.seller_id === actor.id;
    if (!order || !owns) throw notFound('đơn hàng');
    if (order.status === next) return;
    if (options.asBuyer && next === 'DELIVERED' && order.status !== 'SHIPPED') {
      throw new AppError(409, 'INVALID_TRANSITION', 'Chỉ xác nhận đã nhận hàng được với đơn đang giao.');
    }
    if (options.asBuyer && next !== 'DELIVERED' && (next !== 'CANCELLED' || !['PENDING', 'AWAITING_PAYMENT'].includes(order.status))) {
      throw new AppError(409, 'INVALID_TRANSITION', 'Chỉ hủy được đơn chưa được shop xác nhận.');
    }
    // Chuyển từ chờ thanh toán sang chờ xác nhận chỉ do thanh toán (payCheckout).
    if (!options.asBuyer && order.status === 'AWAITING_PAYMENT' && next !== 'CANCELLED') {
      throw new AppError(409, 'INVALID_TRANSITION', 'Đơn đang chờ người mua thanh toán.');
    }
    if (!ORDER_TRANSITIONS[order.status].includes(next)) {
      throw new AppError(409, 'INVALID_TRANSITION',
        `Không thể chuyển đơn từ "${STATUS_LABELS[order.status]}" sang "${STATUS_LABELS[next]}".`);
    }
    const actorKind: OrderActor = options.asBuyer ? 'BUYER' : actorOf(actor);
    const by = { actor: actorKind, actorId: actor.id, note: options.note };
    if (next === 'CANCELLED' && order.status === 'SHIPPED') {
      if (order.shipping_stage !== 'DELIVERY_FAILED') {
        throw new AppError(409, 'INVALID_TRANSITION', 'Đơn đang giao chỉ hủy được sau khi giao không thành công và hàng đã về shop.');
      }
      await cancelLocked(client, order, {
        ...by, reason: 'DELIVERY_FAILED', note: ['Giao không thành công, hàng đã về shop.', options.note].filter(Boolean).join(' '),
      });
      return;
    }
    if (next === 'CANCELLED') {
      await cancelLocked(client, order, { ...by, reason: options.asBuyer ? 'BUYER' : 'SELLER' });
      return;
    }
    if (next === 'SHIPPED') {
      if (!options.shipment) throw new AppError(400, 'SHIPMENT_REQUIRED', 'Hãy chọn đơn vị vận chuyển.');
      const shipment = await saveShipment(client, order, options.shipment, options.sandbox ?? null);
      by.note = [shipment, options.note].filter(Boolean).join(' · ');
    }
    await moveLocked(client, order, next, by);
  });
  return loadOrder(db, orderId);
}

/** Chuyển một đơn đã khóa sang trạng thái kế (không phải hủy) và báo các service liên quan. */
async function moveLocked(client: Queryable, order: OrderRow, next: ShopOrderStatus, by: {
  actor: OrderActor; actorId: string | null; note?: string;
}) {
  const orderId = order.id;
  await client.query(`UPDATE ordering.orders SET status = $2, updated_at = now() WHERE id = $1`, [orderId, next]);
  await addEvent(client, orderId, { type: 'STATUS_CHANGED', label: STATUS_EVENT_LABELS[next], status: next, ...by });
  if (next === 'SHIPPED') {
    await enqueueEvent(client, {
      producer: PRODUCER, type: ORDER_SHIPPED, correlationId: order.checkout_id,
      payload: { orderId, checkoutId: order.checkout_id, sellerId: order.seller_id },
    });
  }
  if (next === 'DELIVERED') {
    const productIds = [...new Set((await purchasedLines(client, orderId)).map(line => line.product_id))];
    await enqueueEvent(client, {
      producer: PRODUCER, type: ORDER_DELIVERED, correlationId: order.checkout_id,
      payload: {
        orderId, buyerId: order.buyer_id, productIds,
        settlement: {
          sellerId: order.seller_id, shopName: order.shop_name, orderNumber: order.order_number, total: Number(order.total),
          subtotal: Number(order.subtotal), commissionRate: Number(order.commission_rate),
          paymentMethod: order.payment_method, deliveredAt: new Date().toISOString(),
        },
      },
    });
  }
}

// ---------- Vận đơn ----------

/** NextShip giả lập đang bật: mỗi chặng kéo dài `stepMs`. */
export type ShippingSandbox = { stepMs: number };

/** Ghi vận đơn cho đơn đã khóa; trả về mô tả để ghi vào nhật ký đơn. */
async function saveShipment(client: Queryable, order: OrderRow, input: ShipmentInput, sandbox: ShippingSandbox | null) {
  const { label, tracking } = CARRIERS[input.carrier];
  if (tracking === 'AUTO' && !sandbox) throw new AppError(400, 'CARRIER_UNAVAILABLE', `${label} đang tắt. Hãy chọn đơn vị khác.`);
  // Mã NextShip suy từ mã đơn nên không trùng: NX-2026-000123 → NS2026000123.
  const code = tracking === 'AUTO' ? order.order_number.replace(/^NX/, 'NS').replaceAll('-', '') : input.trackingCode;
  await client.query(`
    UPDATE ordering.orders SET carrier = $2, tracking_code = $3, shipping_stage = COALESCE(shipping_stage, 'HANDED_OVER'),
      shipping_next_at = $4, updated_at = now() WHERE id = $1`,
  [order.id, input.carrier, code, tracking === 'AUTO' ? new Date(Date.now() + sandbox!.stepMs) : null]);
  return code ? `${label} · ${code}` : label;
}

/** Khóa đơn đang giao của shop để cập nhật vận đơn. */
async function lockShippedOrder(client: Queryable, actor: UserDto, orderId: string) {
  const order = await lockOrder(client, orderId);
  if (!order || (actor.role !== 'ADMIN' && order.seller_id !== actor.id)) throw notFound('đơn hàng');
  if (order.status !== 'SHIPPED') throw new AppError(409, 'NOT_SHIPPED', 'Chỉ cập nhật được vận đơn của đơn đang giao.');
  return order;
}

/** Shop sửa đơn vị vận chuyển hoặc mã vận đơn (nhập nhầm, đổi đơn vị). */
export async function updateShipment(db: Db, actor: UserDto, orderId: string, input: ShipmentInput, sandbox: ShippingSandbox | null) {
  await withTransaction(db, async client => {
    const order = await lockShippedOrder(client, actor, orderId);
    if (order.carrier === input.carrier && (input.carrier === 'NEXTSHIP' || order.tracking_code === input.trackingCode)) return;
    const note = await saveShipment(client, order, input, sandbox);
    await addEvent(client, orderId, {
      type: 'SHIPMENT_UPDATED', label: 'Cập nhật vận đơn', actor: actorOf(actor), actorId: actor.id, note,
    });
  });
  return loadOrder(db, orderId);
}

/** Shop báo chặng mới của đơn đang giao. Đơn NextShip giả lập được cập nhật tay thì thôi tự chạy. */
export async function progressShipment(db: Db, actor: UserDto, orderId: string, { stage, note }: ShipmentProgress) {
  await withTransaction(db, async client => {
    const order = await lockShippedOrder(client, actor, orderId);
    if (!order.carrier) throw new AppError(409, 'SHIPMENT_REQUIRED', 'Hãy nhập vận đơn trước khi cập nhật hành trình.');
    // Cùng chặng mà không ghi gì thêm: bấm trùng, không ghi lại.
    if (order.shipping_stage === stage && !note) return;
    await moveShipment(client, order, stage, { actor: actorOf(actor), actorId: actor.id, note }, null);
  });
  return loadOrder(db, orderId);
}

async function moveShipment(client: Queryable, order: OrderRow, stage: ShipmentStage, by: {
  actor: OrderActor; actorId: string | null; note?: string;
}, nextAt: Date | null) {
  await client.query(`UPDATE ordering.orders SET shipping_stage = $2, shipping_next_at = $3, updated_at = now() WHERE id = $1`,
    [order.id, stage, nextAt]);
  await addEvent(client, order.id, { type: 'SHIPMENT_UPDATED', label: SHIPMENT_STAGE_LABELS[stage], ...by });
}

/**
 * NextShip giả lập: đưa các đơn đến hạn sang chặng kế (bàn giao → đang vận chuyển → đang giao → giao thành công).
 * Nhiều bản service chạy cùng lúc không làm trùng nhờ SKIP LOCKED. Trả về số đơn đã chuyển.
 */
export async function advanceSandboxShipments(db: Db, { stepMs }: ShippingSandbox, now = new Date(), batchSize = 50) {
  return withTransaction(db, async client => {
    const { rows } = await client.query<OrderRow>(`
      SELECT * FROM ordering.orders WHERE status = 'SHIPPED' AND shipping_next_at <= $1
      ORDER BY shipping_next_at LIMIT ${batchSize} FOR UPDATE SKIP LOCKED`, [now]);
    const by = { actor: 'SYSTEM' as const, actorId: null };
    const nextAt = new Date(now.getTime() + stepMs);
    for (const order of rows) {
      if (order.shipping_stage === 'HANDED_OVER') {
        await moveShipment(client, order, 'IN_TRANSIT', { ...by, note: `Đã đến kho trung chuyển ${order.shipping_address.city}` }, nextAt);
      } else if (order.shipping_stage === 'IN_TRANSIT') {
        await moveShipment(client, order, 'OUT_FOR_DELIVERY', by, nextAt);
      } else {
        await moveLocked(client, order, 'DELIVERED', by);
      }
    }
    return rows.length;
  });
}

/**
 * Thanh toán (cổng thanh toán giả lập cho demo) cho mọi đơn của một lần đặt hàng: đơn chuyển sang chờ shop xác nhận.
 * Quá hạn thì không thanh toán được nữa (đơn đã hoặc sắp bị hủy).
 */
export async function payCheckout(db: Db, buyer: UserDto, checkoutId: string, now = new Date()) {
  await withTransaction(db, async client => {
    const { rows: orders } = await client.query<OrderRow>(
      `SELECT * FROM ordering.orders WHERE checkout_id = $1 AND buyer_id = $2 ORDER BY id FOR UPDATE`, [checkoutId, buyer.id]);
    if (!orders.length) throw notFound('đơn hàng');
    const awaiting = orders.filter(order => order.status === 'AWAITING_PAYMENT');
    if (!awaiting.length) {
      if (orders.some(order => order.paid_at)) return;
      throw new AppError(409, 'PAYMENT_NOT_ALLOWED', 'Đơn hàng không ở trạng thái chờ thanh toán.');
    }
    // VietQR được xác nhận khi ngân hàng báo có (service payment), không theo lời người mua.
    if (awaiting.some(order => order.payment_method === 'VIETQR')) {
      throw new AppError(409, 'PAYMENT_VIA_BANK',
        'Đơn VietQR được xác nhận tự động khi ngân hàng báo nhận tiền. Vui lòng chuyển khoản theo mã QR.');
    }
    if (awaiting.some(order => order.payment_due_at && order.payment_due_at <= now)) {
      throw new AppError(409, 'PAYMENT_EXPIRED', 'Đã quá hạn thanh toán, đơn hàng sẽ bị hủy. Vui lòng đặt lại.');
    }
    for (const order of awaiting) {
      await client.query(`
        UPDATE ordering.orders SET status = 'PENDING', paid_at = $2, payment_due_at = NULL, updated_at = now() WHERE id = $1`,
      [order.id, now]);
      await addEvent(client, order.id, {
        type: 'PAYMENT_SUCCEEDED', label: 'Thanh toán thành công, chờ shop xác nhận', actor: 'BUYER', actorId: buyer.id,
        status: 'PENDING', note: `${order.payment_method === 'VIETQR' ? 'VietQR' : 'Thẻ'}: ${Number(order.total).toLocaleString('vi-VN')}₫`,
      });
    }
  });
  return getCheckout(db, buyer.id, checkoutId);
}

/**
 * Hủy các đơn trả trước quá hạn thanh toán (bước bù trừ của saga: kho trả lại hàng đã giữ).
 * Nhiều bản service chạy cùng lúc không hủy trùng nhờ SKIP LOCKED. Trả về số đơn đã hủy.
 */
export async function expireUnpaidOrders(db: Db, now = new Date(), batchSize = 50) {
  return withTransaction(db, async client => {
    const { rows } = await client.query<OrderRow>(`
      SELECT * FROM ordering.orders WHERE status = 'AWAITING_PAYMENT' AND payment_due_at <= $1
      ORDER BY payment_due_at LIMIT ${batchSize} FOR UPDATE SKIP LOCKED`, [now]);
    for (const order of rows) {
      await cancelLocked(client, order, {
        reason: 'PAYMENT_EXPIRED', actor: 'SYSTEM', actorId: null, type: 'PAYMENT_EXPIRED',
        label: 'Đơn hàng bị hủy do quá hạn thanh toán',
      });
    }
    return rows.length;
  });
}

type ReturnInput = z.output<typeof createReturnRequestSchema>;

export async function requestReturn(db: Db, buyer: UserDto, orderId: string, input: ReturnInput) {
  await withTransaction(db, async client => {
    const order = await lockOrder(client, orderId);
    if (!order || order.buyer_id !== buyer.id) throw notFound('đơn hàng');
    if (order.status !== 'DELIVERED') throw new AppError(409, 'RETURN_NOT_ALLOWED', 'Chỉ yêu cầu trả hàng với đơn đã giao.');
    const active = await client.query(
      `SELECT 1 FROM ordering.returns WHERE order_id = $1 AND status <> 'REJECTED'`, [orderId]);
    if (active.rowCount) throw new AppError(409, 'RETURN_EXISTS', 'Đơn này đã có yêu cầu trả hàng.');

    const purchased = new Map((await purchasedLines(client, orderId)).map(line => [lineKey(line.product_id, line.variant), line]));
    const seen = new Set<string>();
    const chosen: PurchasedLine[] = [];
    for (const pick of input.items) {
      const key = lineKey(pick.productId, pick.variant);
      const line = purchased.get(key);
      if (!line) throw new AppError(400, 'RETURN_INVALID', 'Sản phẩm (hoặc phân loại) không thuộc đơn hàng này.');
      if (seen.has(key)) throw new AppError(400, 'RETURN_INVALID', 'Mỗi sản phẩm chỉ chọn một lần.');
      seen.add(key);
      if (pick.quantity > line.quantity) {
        throw new AppError(400, 'RETURN_INVALID', `Số lượng trả của "${lineTitle(line)}" không hợp lệ.`);
      }
      if (pick.quantity > 0) chosen.push({ ...line, quantity: pick.quantity });
    }
    if (!chosen.length) throw new AppError(400, 'RETURN_INVALID', 'Hãy chọn ít nhất một sản phẩm cần trả.');

    const goods = chosen.reduce((sum, line) => sum + Number(line.unit_price) * line.quantity, 0);
    const refundAmount = returnRefund({ subtotal: Number(order.subtotal), discount: Number(order.discount) }, goods);
    const id = `rt-${randomUUID()}`;
    await client.query(`
      INSERT INTO ordering.returns (id, order_id, status, reason, note, refund_amount)
      VALUES ($1, $2, 'REQUESTED', $3, $4, $5)`,
    [id, orderId, input.reason, input.note || null, refundAmount]);
    for (const line of chosen) {
      await client.query(`
        INSERT INTO ordering.return_items (return_id, product_id, title, image, variant, quantity, unit_price)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, line.product_id, line.title, line.image, line.variant, line.quantity, line.unit_price]);
    }
    await addEvent(client, orderId, {
      type: 'RETURN_REQUESTED',
      label: 'Người mua gửi yêu cầu trả hàng',
      actor: 'BUYER',
      actorId: buyer.id,
      note: `${input.reason} — ${chosen.map(line => `${lineTitle(line)} x${line.quantity}`).join(', ')}`,
    });
  });
  return loadOrder(db, orderId);
}

/** Shop duyệt hoặc từ chối trả hàng. Duyệt thì báo kho nhập lại hàng trả (kho trả lời stock.restocked). */
export async function resolveReturn(db: Db, actor: UserDto, returnId: string, approve: boolean, sellerNote?: string) {
  const orderId = await withTransaction(db, async client => {
    const { rows: [found] } = await client.query<{
      status: string; order_id: string; seller_id: string; commission_rate: string; subtotal: string; discount: string;
    }>(`
      SELECT r.status, r.order_id, o.seller_id, o.commission_rate, o.subtotal, o.discount
      FROM ordering.returns r JOIN ordering.orders o ON o.id = r.order_id
      WHERE r.id = $1 FOR UPDATE OF r, o`, [returnId]);
    if (!found || (actor.role !== 'ADMIN' && found.seller_id !== actor.id)) throw notFound('yêu cầu trả hàng');
    if (found.status !== 'REQUESTED') throw new AppError(409, 'RETURN_RESOLVED', 'Yêu cầu này đã được xử lý.');

    await client.query(`
      UPDATE ordering.returns SET status = $2, resolved_at = now(), seller_note = $3 WHERE id = $1`,
    [returnId, approve ? 'APPROVED' : 'REJECTED', sellerNote || null]);
    await addEvent(client, found.order_id, {
      type: approve ? 'RETURN_APPROVED' : 'RETURN_REJECTED',
      label: approve ? 'Shop chấp nhận trả hàng, hoàn tiền cho người mua' : 'Shop từ chối yêu cầu trả hàng',
      actor: actorOf(actor),
      actorId: actor.id,
      note: sellerNote || null,
    });

    if (approve) {
      // Kho nhập lại theo từng phân loại.
      const { rows: items } = await client.query<{ product_id: string; variant: string | null; title: string; quantity: number; amount: string }>(`
        SELECT product_id, variant, min(title) AS title, sum(quantity)::int AS quantity, sum(unit_price * quantity) AS amount
        FROM ordering.return_items WHERE return_id = $1 GROUP BY product_id, variant ORDER BY product_id, variant`, [returnId]);
      const goodsAmount = items.reduce((sum, item) => sum + Number(item.amount), 0);
      const refundAmount = returnRefund({ subtotal: Number(found.subtotal), discount: Number(found.discount) }, goodsAmount);
      // Yêu cầu gửi từ trước khi tiền hoàn trừ mã giảm giá còn lưu giá gốc: chốt lại đúng số sẽ hoàn.
      await client.query(`UPDATE ordering.returns SET refund_amount = $2 WHERE id = $1`, [returnId, refundAmount]);
      await enqueueEvent(client, {
        producer: PRODUCER, type: ORDER_RETURN_APPROVED, correlationId: found.order_id,
        payload: {
          orderId: found.order_id, returnId,
          items: items.map(item => ({
            productId: item.product_id, title: item.title, quantity: item.quantity, ...(item.variant ? { variant: item.variant } : {}),
          })),
          refund: {
            sellerId: found.seller_id, commissionRate: Number(found.commission_rate),
            amount: refundAmount, goodsAmount,
          },
        },
      });
      // Payment trừ tiền của shop theo sự kiện trên; sự kiện này là phần phải trả lại cho người mua.
      const order = await lockOrder(client, found.order_id);
      if (order && refundAmount > 0) {
        await emitRefund(client, order, { amount: refundAmount, reason: 'Trả hàng đã được duyệt.', returnId });
      }
    }
    return found.order_id;
  });
  return loadOrder(db, orderId);
}

/** Kho đã nhập lại hàng trả: ghi vào nhật ký đơn. */
export async function recordRestock(client: Queryable, orderId: string, items: Array<{ title: string; variant?: string; quantity: number }>) {
  if (!items.length) return;
  const { rowCount } = await client.query(`SELECT 1 FROM ordering.orders WHERE id = $1`, [orderId]);
  if (!rowCount) return;
  await addEvent(client, orderId, {
    type: 'RESTOCKED',
    label: 'Hàng trả được nhập lại kho',
    actor: 'SYSTEM',
    actorId: null,
    note: items.map(item => `${item.title}${item.variant ? ` (${item.variant})` : ''} +${item.quantity}`).join(', '),
  });
}
