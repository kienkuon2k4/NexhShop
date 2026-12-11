import {
  CHECKOUT_REQUESTED,
  ORDER_CANCELLED,
  ORDER_DELIVERED,
  ORDER_RETURN_APPROVED,
  ORDER_SHIPPED,
  STOCK_REJECTED,
  STOCK_RESERVED,
  STOCK_RESTOCKED,
  checkoutRequestedPayloadSchema,
  effectiveUnitPrice,
  orderCancelledPayloadSchema,
  orderDeliveredPayloadSchema,
  orderReturnApprovedPayloadSchema,
  orderShippedPayloadSchema,
  priceCheckout,
  readVariants,
  variantProblem,
  voucherIneligibility,
  type CheckoutRequestedPayload,
  type StockReservedPayload,
  type VoucherDto,
} from '@nextshop/contracts';
import { enqueueEvent, type EventHandler } from '@nextshop/platform/messaging';
import type { Queryable } from '../../data/db.ts';
import { AppError } from '../../http/errors.ts';
import * as catalog from '../catalog/repository.ts';
import { getCommissionRate } from '../finance/repository.ts';
import { consumeVoucher, lockVoucher, recordFlashSaleSold } from '../promotions/repository.ts';
import { recordPurchases } from '../reviews/repository.ts';

const PRODUCER = 'core';

type Line = catalog.StockLine;

/** Gộp các dòng cùng sản phẩm và phân loại, theo thứ tự cố định. */
function mergeLines(lines: Line[]): Line[] {
  const merged = new Map<string, Line>();
  for (const { productId, variant, quantity } of lines) {
    const key = catalog.stockKey(productId, variant ?? '');
    merged.set(key, { productId, ...(variant ? { variant } : {}), quantity: (merged.get(key)?.quantity ?? 0) + quantity });
  }
  return [...merged].sort(([a], [b]) => a.localeCompare(b)).map(([, line]) => line);
}

/**
 * Kiểm tra và giữ hàng cho một lần đặt hàng, trong transaction của nơi gọi: giá lấy từ danh mục (theo phân loại đã
 * chọn, giá flash sale nếu đang chạy), trừ voucher và suất flash sale, giữ hàng theo từng shop. Tồn kho tính riêng từng
 * phân loại, suất flash sale tính chung cho sản phẩm. Lỗi nghiệp vụ (hết hàng, giá đổi, voucher...) ném AppError; nơi gọi
 * hoàn tác phần đã làm.
 */
export async function reserveForCheckout(client: Queryable, request: CheckoutRequestedPayload)
  : Promise<StockReservedPayload> {
  const now = new Date(request.requestedAt);
  const products = await catalog.lockProducts(client, request.items.map(item => item.productId));
  const demand = new Map<string, number>();
  for (const item of request.items) {
    const product = products.get(item.productId);
    if (!product || product.deleted_at || product.hidden_at) {
      throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'Có sản phẩm trong giỏ không còn bán. Vui lòng xóa khỏi giỏ hàng.',
        { productId: item.productId });
    }
    if (product.seller_id === request.buyerId) {
      throw new AppError(400, 'OWN_PRODUCT', 'Bạn không thể mua sản phẩm của chính shop mình.', { productId: item.productId });
    }
    const problem = variantProblem({ variants: readVariants(product.data.variants) }, item.variant);
    if (problem) {
      throw new AppError(409, problem, problem === 'VARIANT_REQUIRED'
        ? `Hãy chọn phân loại của "${product.title}" trước khi đặt hàng.`
        : `Phân loại "${item.variant}" của "${product.title}" không còn bán. Vui lòng chọn lại.`,
      { productId: item.productId, variant: item.variant ?? null });
    }
    demand.set(item.productId, (demand.get(item.productId) ?? 0) + item.quantity);
  }
  const variantStock = await catalog.lockVariantStock(client, [...demand.keys()]);
  for (const { productId, variant, quantity } of mergeLines(request.items)) {
    const product = products.get(productId)!;
    const stock = variant ? variantStock.get(catalog.stockKey(productId, variant)) : product;
    const available = Math.max(stock ? stock.on_hand - stock.reserved : 0, 0);
    if (available < quantity) {
      const name = variant ? `"${product.title}" (${variant})` : `"${product.title}"`;
      throw new AppError(409, 'OUT_OF_STOCK',
        available === 0 ? `${name} đã hết hàng.` : `${name} chỉ còn ${available} sản phẩm.`,
        { productId, variant: variant ?? null, available });
    }
  }
  for (const [productId, quantity] of demand) {
    const product = products.get(productId)!;
    if (product.flash_sale_price !== null && product.flash_sale_quota !== null && quantity > product.flash_sale_quota) {
      throw new AppError(409, 'FLASH_SALE_LIMIT',
        `"${product.title}" chỉ còn ${product.flash_sale_quota} suất giá flash sale. Vui lòng giảm số lượng.`,
        { productId, available: product.flash_sale_quota });
    }
  }

  const lines = request.items.map(item => {
    const product = products.get(item.productId)!;
    return {
      item,
      product,
      sellerId: product.seller_id,
      quantity: item.quantity,
      unitPrice: effectiveUnitPrice({
        price: product.price, isFlashSale: product.flash_sale_price !== null, flashSalePrice: product.flash_sale_price,
        variants: readVariants(product.data.variants),
      }, item.variant),
    };
  });

  let voucher: VoucherDto | null = null;
  if (request.voucherCode) {
    voucher = await lockVoucher(client, request.voucherCode);
    if (!voucher) throw new AppError(400, 'VOUCHER_INVALID', `Mã "${request.voucherCode}" không hợp lệ hoặc đã hết hạn.`);
    const reason = voucherIneligibility(voucher, lines, now);
    if (reason) throw new AppError(400, 'VOUCHER_INVALID', reason);
    await consumeVoucher(client, voucher.code);
  }

  const pricing = priceCheckout(lines, voucher);
  if (request.expectedTotal !== undefined && request.expectedTotal !== pricing.total) {
    throw new AppError(409, 'PRICE_CHANGED',
      'Giá hoặc khuyến mãi vừa thay đổi. Vui lòng kiểm tra lại giỏ hàng trước khi đặt.', { total: pricing.total });
  }

  for (const line of mergeLines(request.items)) await catalog.reserveStock(client, line);
  for (const [productId, quantity] of demand) {
    if (products.get(productId)!.flash_sale_price !== null) {
      const ended = await catalog.consumeFlashSaleQuota(client, productId, quantity);
      await recordFlashSaleSold(client, productId, quantity, ended);
    }
  }

  const shops = pricing.shops.map(shop => {
    const shopLines = lines.filter(line => line.sellerId === shop.sellerId);
    return {
      shop,
      reserved: mergeLines(shopLines.map(line => line.item)),
      payload: {
        ...shop,
        shopName: shopLines[0].product.shop_name,
        voucherCode: voucher && (shop.discount > 0 || shop.shippingDiscount > 0) ? voucher.code : null,
        lines: shopLines.map(line => {
          const snapshot = catalog.toProductDto(line.product);
          return {
            productId: line.product.id,
            title: line.product.title,
            image: typeof snapshot.image === 'string' ? snapshot.image : null,
            variant: line.item.variant ?? null,
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            product: snapshot as Record<string, unknown>,
          };
        }),
      },
    };
  });
  for (const { shop, reserved } of shops) {
    await client.query(`INSERT INTO catalog.reservations (checkout_id, seller_id, items, status) VALUES ($1, $2, $3, 'RESERVED')`,
      [request.checkoutId, shop.sellerId, JSON.stringify(reserved)]);
  }
  return {
    checkoutId: request.checkoutId,
    commissionRate: await getCommissionRate(client),
    shops: shops.map(entry => entry.payload),
  };
}

/** Khóa phần đã giữ của một đơn; null nếu kho chưa từng giữ (sự kiện lạ, bỏ qua). */
async function lockReservation(client: Queryable, checkoutId: string, sellerId: string) {
  const { rows } = await client.query<{ items: Line[]; status: 'RESERVED' | 'RELEASED' | 'SHIPPED' }>(
    `SELECT items, status FROM catalog.reservations WHERE checkout_id = $1 AND seller_id = $2 FOR UPDATE`,
    [checkoutId, sellerId]);
  return rows[0] ?? null;
}

async function settleReservation(client: Queryable, ref: { checkoutId: string; sellerId: string }, to: 'RELEASED' | 'SHIPPED') {
  const reservation = await lockReservation(client, ref.checkoutId, ref.sellerId);
  // Đã trả lại hoặc đã xuất kho thì không làm lại (an toàn khi sự kiện đến trùng hoặc trễ).
  if (!reservation || reservation.status !== 'RESERVED') return;
  await catalog.lockProducts(client, reservation.items.map(line => line.productId));
  for (const line of reservation.items) {
    if (to === 'RELEASED') await catalog.releaseStock(client, line);
    else await catalog.shipStock(client, line);
  }
  await client.query(`UPDATE catalog.reservations SET status = $3, updated_at = now() WHERE checkout_id = $1 AND seller_id = $2`,
    [ref.checkoutId, ref.sellerId, to]);
}

/** Giao không thành công, hàng đã về shop: nhập lại hàng đã xuất (hoặc chỉ trả phần đang giữ nếu chưa kịp xuất). */
async function returnUndelivered(client: Queryable, ref: { checkoutId: string; sellerId: string }) {
  const reservation = await lockReservation(client, ref.checkoutId, ref.sellerId);
  if (reservation?.status !== 'SHIPPED') return settleReservation(client, ref, 'RELEASED');
  await catalog.lockProducts(client, reservation.items.map(line => line.productId));
  for (const line of reservation.items) await catalog.unshipStock(client, line);
  await client.query(`UPDATE catalog.reservations SET status = 'RELEASED', updated_at = now() WHERE checkout_id = $1 AND seller_id = $2`,
    [ref.checkoutId, ref.sellerId]);
}

/** Sự kiện core (kho) nhận từ service ordering. */
export const inventoryEventHandlers: Record<string, EventHandler> = {
  [CHECKOUT_REQUESTED]: async (event, client) => {
    const request = checkoutRequestedPayloadSchema.parse(event.payload);
    const correlationId = request.checkoutId;
    // Lỗi nghiệp vụ hoàn tác phần đã giữ (savepoint) rồi báo từ chối; lỗi khác ném ra để thử lại.
    await client.query('SAVEPOINT reserve');
    try {
      const reserved = await reserveForCheckout(client, request);
      await client.query('RELEASE SAVEPOINT reserve');
      await enqueueEvent(client, { producer: PRODUCER, type: STOCK_RESERVED, payload: reserved, correlationId });
    } catch (error) {
      if (!(error instanceof AppError) || error.status >= 500) throw error;
      await client.query('ROLLBACK TO SAVEPOINT reserve');
      await enqueueEvent(client, {
        producer: PRODUCER,
        type: STOCK_REJECTED,
        payload: { checkoutId: request.checkoutId, code: error.code, message: error.message, details: error.details },
        correlationId,
      });
    }
  },

  [ORDER_CANCELLED]: async (event, client) => {
    const { reason, ...ref } = orderCancelledPayloadSchema.parse(event.payload);
    if (reason === 'DELIVERY_FAILED') await returnUndelivered(client, ref);
    else await settleReservation(client, ref, 'RELEASED');
  },

  [ORDER_SHIPPED]: async (event, client) => {
    await settleReservation(client, orderShippedPayloadSchema.parse(event.payload), 'SHIPPED');
  },

  // Hàng trả được nhập lại kho đúng một lần (inbox chặn sự kiện trùng); sản phẩm hoặc phân loại đã bỏ khỏi danh mục thì bỏ qua.
  [ORDER_RETURN_APPROVED]: async (event, client) => {
    const { orderId, returnId, items } = orderReturnApprovedPayloadSchema.parse(event.payload);
    await catalog.lockProducts(client, items.map(item => item.productId));
    const restocked = [];
    for (const item of items) {
      if (await catalog.restockReturned(client, item)) restocked.push(item);
    }
    await enqueueEvent(client, {
      producer: PRODUCER, type: STOCK_RESTOCKED, payload: { orderId, returnId, items: restocked }, correlationId: orderId,
    });
  },

  [ORDER_DELIVERED]: async (event, client) => {
    const { buyerId, productIds } = orderDeliveredPayloadSchema.parse(event.payload);
    await recordPurchases(client, buyerId, productIds);
  },
};
