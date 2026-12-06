import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  DELIVERY_ESTIMATES,
  commissionFee,
  ORDER_TRANSITIONS,
  effectiveUnitPrice,
  priceCheckout,
  voucherIneligibility,
  type AddressDto,
  type OrderActor,
  type OrderDto,
  type OrderEventDto,
  type OrderEventType,
  type OrderItemDto,
  type PaymentMethod,
  type ReturnDto,
  type ShippingMethod,
  type ShopOrderStatus,
  type UserDto,
  type VoucherDto,
  type checkoutRequestSchema,
  type createReturnRequestSchema,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '../../db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import * as catalog from '../catalog/repository.ts';
import { getCommissionRate } from '../finance/repository.ts';
import type { UserDirectory } from '../../users.ts';
import { consumeVoucher, lockVoucher, recordFlashSaleSold } from '../promotions/repository.ts';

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
  created_at: Date;
  updated_at: Date;
};

export const STATUS_LABELS: Record<ShopOrderStatus, string> = {
  PENDING: 'Chờ xác nhận',
  PACKING: 'Đang đóng gói',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

const STATUS_EVENT_LABELS: Record<ShopOrderStatus, string> = {
  PENDING: 'Đặt hàng thành công',
  PACKING: 'Shop đang đóng gói',
  SHIPPED: 'Đã bàn giao đơn vị vận chuyển',
  DELIVERED: 'Giao hàng thành công',
  CANCELLED: 'Đơn hàng đã bị hủy',
};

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
    refund_amount: number; seller_note: string | null; requested_at: Date; resolved_at: Date | null;
  }>(`SELECT * FROM ordering.returns WHERE order_id = ANY($1) ORDER BY requested_at`, [ids]);
  const returnItems = await q.query<{
    return_id: string; product_id: string; title: string; image: string | null; quantity: number; unit_price: number;
  }>(`SELECT * FROM ordering.return_items WHERE return_id = ANY($1) ORDER BY product_id`, [returns.rows.map(r => r.id)]);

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
    subtotal: row.subtotal,
    shippingFee: row.shipping_fee,
    discount: row.discount,
    shippingDiscount: row.shipping_discount,
    total: row.total,
    voucherCode: row.voucher_code,
    commissionRate: Number(row.commission_rate),
    commissionFee: commissionFee(row.subtotal, Number(row.commission_rate)),
    deliveryEstimate: row.delivery_estimate,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    items: (itemsByOrder.get(row.id) ?? []).map((item): OrderItemDto => ({
      productId: item.product_id,
      title: item.title,
      image: item.image,
      variant: item.variant,
      unitPrice: item.unit_price,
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
        quantity: item.quantity,
        unitPrice: item.unit_price,
      })),
      reason: ret.reason,
      note: ret.note,
      refundAmount: ret.refund_amount,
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
export const listSellerOrders = (db: Db, sellerId: string) => loadOrders(db, 'seller_id = $1', [sellerId]);
export const listAllOrders = (db: Db) => loadOrders(db, 'true', [], 500);

/** Người mua đã nhận thành công (đơn DELIVERED) ít nhất một đơn có sản phẩm này chưa. */
export async function hasDeliveredPurchase(db: Queryable, buyerId: string, productId: string) {
  const { rowCount } = await db.query(`
    SELECT 1 FROM ordering.orders o JOIN ordering.order_items i ON i.order_id = o.id
    WHERE o.buyer_id = $1 AND o.status = 'DELIVERED' AND i.product_id = $2 LIMIT 1`, [buyerId, productId]);
  return !!rowCount;
}

// ---------- Ghi ----------

async function addEvent(client: Queryable, orderId: string, event: {
  type: OrderEventType; label: string; actor: OrderActor; actorId: string | null;
  status?: ShopOrderStatus; note?: string | null;
}) {
  await client.query(
    `INSERT INTO ordering.order_events (order_id, type, label, actor, actor_id, status, note) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [orderId, event.type, event.label, event.actor, event.actorId, event.status ?? null, event.note ?? null]);
}

async function lockOrder(client: Queryable, id: string) {
  const { rows } = await client.query<OrderRow>(`SELECT * FROM ordering.orders WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

/** Tổng số lượng theo sản phẩm của một đơn (một sản phẩm có thể nằm ở nhiều dòng khác phân loại). */
async function orderQuantities(client: Queryable, orderId: string) {
  const { rows } = await client.query<{ product_id: string; title: string; image: string | null; quantity: number; unit_price: number }>(`
    SELECT product_id, min(title) AS title, min(image) AS image, sum(quantity)::int AS quantity, min(unit_price) AS unit_price
    FROM ordering.order_items WHERE order_id = $1 GROUP BY product_id ORDER BY product_id`, [orderId]);
  return rows;
}

const actorOf = (user: UserDto): OrderActor => (user.role === 'ADMIN' ? 'SYSTEM' : 'SELLER');

type CheckoutInput = z.output<typeof checkoutRequestSchema>;

/**
 * Đặt hàng: giá lấy từ danh mục, tồn kho được giữ ngay trong cùng transaction nên không bán vượt số hàng có.
 * Giỏ có sản phẩm của nhiều shop được tách thành một đơn cho mỗi shop.
 * Gửi lại cùng checkoutId trả về các đơn đã tạo, không tạo đơn trùng.
 */
export async function checkout(db: Db, users: UserDirectory, buyer: UserDto, input: CheckoutInput, now = new Date()): Promise<OrderDto[]> {
  // Địa chỉ thuộc service identity; chụp lại vào đơn để đơn không đổi khi người mua sửa sổ địa chỉ.
  const address = await users.findAddress(buyer.id, input.addressId);
  if (!address) throw new AppError(400, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ nhận hàng. Vui lòng chọn lại.');

  const orderIds = await withTransaction(db, async client => {
    const claimed = await client.query(
      `INSERT INTO ordering.checkouts (id, buyer_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [input.checkoutId, buyer.id]);
    if (!claimed.rowCount) {
      const owner = await client.query<{ buyer_id: string }>(`SELECT buyer_id FROM ordering.checkouts WHERE id = $1`, [input.checkoutId]);
      if (owner.rows[0]?.buyer_id !== buyer.id) throw new AppError(409, 'CHECKOUT_CONFLICT', 'Mã đặt hàng đã được sử dụng.');
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM ordering.orders WHERE checkout_id = $1 ORDER BY order_number`, [input.checkoutId]);
      return existing.rows.map(row => row.id);
    }

    const products = await catalog.lockProducts(client, input.items.map(item => item.productId));
    const demand = new Map<string, number>();
    for (const item of input.items) {
      const product = products.get(item.productId);
      if (!product || product.deleted_at) {
        throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'Có sản phẩm trong giỏ không còn bán. Vui lòng xóa khỏi giỏ hàng.',
          { productId: item.productId });
      }
      if (product.seller_id === buyer.id) {
        throw new AppError(400, 'OWN_PRODUCT', 'Bạn không thể mua sản phẩm của chính shop mình.', { productId: item.productId });
      }
      demand.set(item.productId, (demand.get(item.productId) ?? 0) + item.quantity);
    }
    for (const [productId, quantity] of demand) {
      const product = products.get(productId)!;
      const available = product.on_hand - product.reserved;
      if (available < quantity) {
        throw new AppError(409, 'OUT_OF_STOCK',
          available <= 0 ? `"${product.title}" đã hết hàng.` : `"${product.title}" chỉ còn ${available} sản phẩm.`,
          { productId, available: Math.max(available, 0) });
      }
      if (product.flash_sale_price !== null && product.flash_sale_quota !== null && quantity > product.flash_sale_quota) {
        throw new AppError(409, 'FLASH_SALE_LIMIT',
          `"${product.title}" chỉ còn ${product.flash_sale_quota} suất giá flash sale. Vui lòng giảm số lượng.`,
          { productId, available: product.flash_sale_quota });
      }
    }

    const lines = input.items.map(item => {
      const product = products.get(item.productId)!;
      return {
        item,
        product,
        sellerId: product.seller_id,
        quantity: item.quantity,
        unitPrice: effectiveUnitPrice({
          price: product.price, isFlashSale: product.flash_sale_price !== null, flashSalePrice: product.flash_sale_price,
        }),
      };
    });

    let voucher: VoucherDto | null = null;
    if (input.voucherCode) {
      voucher = await lockVoucher(client, input.voucherCode);
      if (!voucher) throw new AppError(400, 'VOUCHER_INVALID', `Mã "${input.voucherCode}" không hợp lệ hoặc đã hết hạn.`);
      const reason = voucherIneligibility(voucher, lines, now);
      if (reason) throw new AppError(400, 'VOUCHER_INVALID', reason);
      await consumeVoucher(client, voucher.code);
    }

    const pricing = priceCheckout(lines, voucher);
    if (input.expectedTotal !== undefined && input.expectedTotal !== pricing.total) {
      throw new AppError(409, 'PRICE_CHANGED',
        'Giá hoặc khuyến mãi vừa thay đổi. Vui lòng kiểm tra lại giỏ hàng trước khi đặt.', { total: pricing.total });
    }

    const commissionRate = await getCommissionRate(client);
    const ids: string[] = [];
    for (const shop of pricing.shops) {
      const id = `ord-${randomUUID()}`;
      const { rows: [{ seq }] } = await client.query<{ seq: number }>(`SELECT nextval('ordering.order_number_seq') AS seq`);
      const shopLines = lines.filter(line => line.sellerId === shop.sellerId);
      const usedVoucher = voucher && (shop.discount > 0 || shop.shippingDiscount > 0) ? voucher.code : null;
      await client.query(`
        INSERT INTO ordering.orders (id, order_number, checkout_id, buyer_id, seller_id, shop_name, status, payment_method,
          shipping_method, shipping_address, note, subtotal, shipping_fee, discount, shipping_discount, total, voucher_code,
          delivery_estimate, commission_rate)
        VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [id, `NX-${now.getFullYear()}-${String(seq).padStart(6, '0')}`, input.checkoutId, buyer.id, shop.sellerId,
        shopLines[0].product.shop_name, input.paymentMethod, input.shippingMethod, address, input.note ?? null,
        shop.subtotal, shop.shippingFee, shop.discount, shop.shippingDiscount, shop.total, usedVoucher,
        DELIVERY_ESTIMATES[input.shippingMethod], commissionRate]);
      for (const [index, line] of shopLines.entries()) {
        const snapshot = catalog.toProductDto(line.product);
        await client.query(`
          INSERT INTO ordering.order_items (order_id, line_no, product_id, title, image, variant, unit_price, quantity, product)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, index + 1, line.product.id, line.product.title, typeof snapshot.image === 'string' ? snapshot.image : null,
          line.item.variant ?? null, line.unitPrice, line.quantity, snapshot]);
      }
      await addEvent(client, id, {
        type: 'CREATED', label: STATUS_EVENT_LABELS.PENDING, actor: 'BUYER', actorId: buyer.id, status: 'PENDING',
      });
      ids.push(id);
    }
    for (const [productId, quantity] of demand) {
      await catalog.reserveStock(client, productId, quantity);
      if (products.get(productId)!.flash_sale_price !== null) {
        const ended = await catalog.consumeFlashSaleQuota(client, productId, quantity);
        await recordFlashSaleSold(client, productId, quantity, ended);
      }
    }
    return ids;
  });
  return loadOrders(db, 'id = ANY($1)', [orderIds]);
}

/**
 * Đổi trạng thái đơn. Người bán xử lý đơn của shop mình; người mua chỉ hủy được đơn đang chờ xác nhận.
 * Hủy trả lại hàng đã giữ; bàn giao vận chuyển trừ hàng khỏi kho.
 */
export async function changeStatus(db: Db, actor: UserDto, orderId: string, next: ShopOrderStatus, options: {
  asBuyer?: boolean; note?: string;
} = {}) {
  await withTransaction(db, async client => {
    const order = await lockOrder(client, orderId);
    const owns = options.asBuyer ? order?.buyer_id === actor.id : actor.role === 'ADMIN' || order?.seller_id === actor.id;
    if (!order || !owns) throw notFound('đơn hàng');
    if (order.status === next) return;
    if (options.asBuyer && (next !== 'CANCELLED' || order.status !== 'PENDING')) {
      throw new AppError(409, 'INVALID_TRANSITION', 'Chỉ hủy được đơn đang chờ xác nhận.');
    }
    if (!ORDER_TRANSITIONS[order.status].includes(next)) {
      throw new AppError(409, 'INVALID_TRANSITION',
        `Không thể chuyển đơn từ "${STATUS_LABELS[order.status]}" sang "${STATUS_LABELS[next]}".`);
    }
    if (next === 'CANCELLED' || next === 'SHIPPED') {
      const quantities = await orderQuantities(client, orderId);
      await catalog.lockProducts(client, quantities.map(line => line.product_id));
      for (const line of quantities) {
        if (next === 'CANCELLED') await catalog.releaseStock(client, line.product_id, line.quantity);
        else await catalog.shipStock(client, line.product_id, line.quantity);
      }
    }
    await client.query(`UPDATE ordering.orders SET status = $2, updated_at = now() WHERE id = $1`, [orderId, next]);
    await addEvent(client, orderId, {
      type: 'STATUS_CHANGED',
      label: STATUS_EVENT_LABELS[next],
      actor: options.asBuyer ? 'BUYER' : actorOf(actor),
      actorId: actor.id,
      status: next,
      note: options.note,
    });
  });
  return loadOrder(db, orderId);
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

    const purchased = new Map((await orderQuantities(client, orderId)).map(line => [line.product_id, line]));
    const seen = new Set<string>();
    const chosen = [];
    for (const pick of input.items) {
      const line = purchased.get(pick.productId);
      if (!line) throw new AppError(400, 'RETURN_INVALID', 'Sản phẩm không thuộc đơn hàng này.');
      if (seen.has(pick.productId)) throw new AppError(400, 'RETURN_INVALID', 'Mỗi sản phẩm chỉ chọn một lần.');
      seen.add(pick.productId);
      if (pick.quantity > line.quantity) {
        throw new AppError(400, 'RETURN_INVALID', `Số lượng trả của "${line.title}" không hợp lệ.`);
      }
      if (pick.quantity > 0) chosen.push({ ...line, quantity: pick.quantity });
    }
    if (!chosen.length) throw new AppError(400, 'RETURN_INVALID', 'Hãy chọn ít nhất một sản phẩm cần trả.');

    const id = `rt-${randomUUID()}`;
    await client.query(`
      INSERT INTO ordering.returns (id, order_id, status, reason, note, refund_amount)
      VALUES ($1, $2, 'REQUESTED', $3, $4, $5)`,
    [id, orderId, input.reason, input.note || null, chosen.reduce((sum, line) => sum + line.unit_price * line.quantity, 0)]);
    for (const line of chosen) {
      await client.query(`
        INSERT INTO ordering.return_items (return_id, product_id, title, image, quantity, unit_price)
        VALUES ($1, $2, $3, $4, $5, $6)`, [id, line.product_id, line.title, line.image, line.quantity, line.unit_price]);
    }
    await addEvent(client, orderId, {
      type: 'RETURN_REQUESTED',
      label: 'Người mua gửi yêu cầu trả hàng',
      actor: 'BUYER',
      actorId: buyer.id,
      note: `${input.reason} — ${chosen.map(line => `${line.title} x${line.quantity}`).join(', ')}`,
    });
  });
  return loadOrder(db, orderId);
}

/** Shop duyệt hoặc từ chối trả hàng. Khi duyệt, hàng trả được cộng lại vào kho đúng một lần. */
export async function resolveReturn(db: Db, actor: UserDto, returnId: string, approve: boolean, sellerNote?: string) {
  const orderId = await withTransaction(db, async client => {
    const { rows: [found] } = await client.query<{ status: string; order_id: string; seller_id: string }>(`
      SELECT r.status, r.order_id, o.seller_id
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
      const { rows: items } = await client.query<{ product_id: string; title: string; quantity: number }>(
        `SELECT product_id, title, quantity FROM ordering.return_items WHERE return_id = $1 ORDER BY product_id`, [returnId]);
      await catalog.lockProducts(client, items.map(item => item.product_id));
      const restocked = [];
      for (const item of items) {
        if (await catalog.restockReturned(client, item.product_id, item.quantity)) restocked.push(item);
      }
      if (restocked.length) {
        await addEvent(client, found.order_id, {
          type: 'RESTOCKED',
          label: 'Hàng trả được nhập lại kho',
          actor: 'SYSTEM',
          actorId: null,
          note: restocked.map(item => `${item.title} +${item.quantity}`).join(', '),
        });
      }
    }
    return found.order_id;
  });
  return loadOrder(db, orderId);
}
