import {
  FLASH_SALE_ENDED,
  FLASH_SALE_STARTED,
  ORDER_REFUNDED,
  PAYMENT_SUCCEEDED,
  STOCK_REJECTED,
  STOCK_RESERVED,
  STOCK_RESTOCKED,
  flashSaleEndedPayloadSchema,
  flashSaleStartedPayloadSchema,
  orderRefundedPayloadSchema,
  paymentSucceededPayloadSchema,
  stockRejectedPayloadSchema,
  stockReservedPayloadSchema,
  stockRestockedPayloadSchema,
} from '@nextshop/contracts';
import type { Db } from '@nextshop/platform/db';
import type { EventHandler } from '@nextshop/platform/messaging';
import type { FlashGate } from '../domain/flash-gate.ts';
import * as repo from '../data/repository.ts';

/**
 * Sự kiện ordering nhận từ kho (core) trong saga đặt hàng:
 *   checkout.requested ──▶ kho ──▶ stock.reserved: tạo đơn (COD: chờ xác nhận; trả trước: chờ thanh toán)
 *                              └─▶ stock.rejected: lần đặt hàng bị từ chối, kèm lý do
 *   order.return_approved ──▶ kho ──▶ stock.restocked: ghi nhật ký nhập lại kho
 * Cùng với đó, flash_sale.started/ended từ core cập nhật cổng suất flash sale (domain/flash-gate.ts):
 * kho giữ hàng thì suất đã giữ ở cổng thành đã dùng, kho từ chối thì trả lại suất.
 * Redis lỗi khi cập nhật cổng thì handler ném lỗi tạm thời: consumer thử lại, suất không bị thất thoát.
 */
export function sagaHandlers(options: { paymentTimeoutMs: number; gate?: FlashGate | null }): Record<string, EventHandler> {
  const gate = options.gate ?? null;
  return {
    [STOCK_RESERVED]: async (event, client) => {
      const reserved = stockReservedPayloadSchema.parse(event.payload);
      await repo.completeCheckout(client, reserved, options.paymentTimeoutMs);
      // Không cần đợi: hold tự hết hạn; bỏ sớm chỉ để Redis gọn.
      await gate?.settle(reserved.checkoutId).catch(() => {});
    },
    [STOCK_REJECTED]: async (event, client) => {
      const rejected = stockRejectedPayloadSchema.parse(event.payload);
      await gate?.release(rejected.checkoutId);
      await repo.rejectCheckout(client, rejected);
    },
    ...(gate ? {
      [FLASH_SALE_STARTED]: async event => {
        const { productId, quota, startedAt } = flashSaleStartedPayloadSchema.parse(event.payload);
        await gate.started(productId, quota, startedAt);
      },
      [FLASH_SALE_ENDED]: async event => {
        const { productId, endedAt } = flashSaleEndedPayloadSchema.parse(event.payload);
        await gate.ended(productId, endedAt);
      },
    } : {}),
    [PAYMENT_SUCCEEDED]: async (event, client) => {
      await repo.applyPayment(client, paymentSucceededPayloadSchema.parse(event.payload));
    },
    [ORDER_REFUNDED]: async (event, client) => {
      await repo.recordRefund(client, orderRefundedPayloadSchema.parse(event.payload));
    },
    [STOCK_RESTOCKED]: async (event, client) => {
      const { orderId, items } = stockRestockedPayloadSchema.parse(event.payload);
      await repo.recordRestock(client, orderId, items);
    },
  };
}

type Log = { info: (msg: string) => void; error: (obj: object, msg: string) => void };

/** Chạy `task` định kỳ, không chạy chồng lên lần trước. */
function every(intervalMs: number, log: Log, problem: string, task: () => Promise<void>) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await task();
    } catch (error) {
      log.error({ err: error }, problem);
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref();
  return { close: () => clearInterval(timer) };
}

/** Định kỳ hủy đơn trả trước quá hạn thanh toán (bước bù trừ: kho trả lại hàng đã giữ). */
export const startPaymentExpiry = (db: Db, log: Log, intervalMs = 15_000) =>
  every(intervalMs, log, 'Không hủy được đơn quá hạn thanh toán', async () => {
    const expired = await repo.expireUnpaidOrders(db);
    if (expired) log.info(`Đã hủy ${expired} đơn quá hạn thanh toán`);
  });

/** Định kỳ chạy hành trình của các đơn giao bằng NextShip giả lập. */
export const startShippingSandbox = (db: Db, log: Log, sandbox: repo.ShippingSandbox, intervalMs = 3_000) =>
  every(intervalMs, log, 'Không cập nhật được hành trình NextShip', async () => {
    await repo.advanceSandboxShipments(db, sandbox);
  });
