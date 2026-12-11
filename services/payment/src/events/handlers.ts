import {
  ORDER_REFUND_REQUIRED, PAYMENT_REFUND_REQUIRED, PAYMENT_REQUESTED, orderRefundRequiredPayloadSchema,
  paymentRefundRequiredPayloadSchema, paymentRequestedPayloadSchema,
} from '@nextshop/contracts';
import type { Db } from '@nextshop/platform/db';
import type { EventHandler } from '@nextshop/platform/messaging';
import type { Provider } from '../clients/provider.ts';
import * as refunds from '../data/refunds.ts';
import * as repo from '../data/repository.ts';
import { sendDueRefunds } from '../domain/refunds.ts';

type Log = { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };

/** Sự kiện từ ordering. Cổng tạm lỗi khi tạo link thì handler ném 503: consumer thử lại. */
export function paymentHandlers(provider: Provider, autoRefundMax: number): Record<string, EventHandler> {
  const policy = { refundsTo: provider.refundsTo, max: autoRefundMax };
  return {
    [PAYMENT_REQUESTED]: async (event, client) => {
      await repo.createIntent(client, paymentRequestedPayloadSchema.parse(event.payload), provider);
    },
    [PAYMENT_REFUND_REQUIRED]: async (event, client) => {
      const { checkoutId, reason } = paymentRefundRequiredPayloadSchema.parse(event.payload);
      await repo.markRefundRequired(client, checkoutId, reason);
    },
    [ORDER_REFUND_REQUIRED]: async (event, client) => {
      await refunds.addRefund(client, orderRefundRequiredPayloadSchema.parse(event.payload), policy);
    },
  };
}

/**
 * Đối soát định kỳ: hỏi lại cổng các yêu cầu còn chờ (lỡ webhook thì vẫn ghi nhận tiền), rồi cho hết hạn các yêu cầu
 * quá hạn và hủy link ở cổng.
 */
export async function reconcileOnce(db: Db, provider: Provider, log: Log, now = new Date()) {
  let paid = 0;
  for (const intent of await repo.pendingForReconcile(db, new Date(now.getTime() - 60_000))) {
    try {
      const reported = await provider.reportedPaid(Number(intent.order_code));
      if (reported !== null && await repo.applyReported(db, intent.checkout_id, reported, now)) paid += 1;
    } catch (error) {
      log.warn({ err: error instanceof Error ? error.message : error, checkoutId: intent.checkout_id }, 'Không hỏi được cổng thanh toán');
    }
  }
  const expired = await repo.expireDue(db, now);
  for (const intent of expired) {
    await provider.cancel(Number(intent.order_code)).catch(error =>
      log.warn({ err: error instanceof Error ? error.message : error, checkoutId: intent.checkout_id }, 'Không hủy được link thanh toán'));
  }
  if (paid || expired.length) log.info({ paid, expired: expired.length }, 'Đối soát thanh toán');
  return { paid, expired: expired.length };
}

/** Chạy `task` đều đặn, không chồng lượt. close() chờ lượt đang chạy xong. */
function every(intervalMs: number, task: () => Promise<unknown>, onError: (error: unknown) => void) {
  let running: Promise<void> | null = null;
  const timer = setInterval(() => {
    running ??= task().then(() => {}, onError).finally(() => { running = null; });
  }, intervalMs);
  timer.unref();
  return {
    async close() {
      clearInterval(timer);
      await running;
    },
  };
}

type LoopLog = Log & { error: (obj: object, msg: string) => void };

export const startReconciler = (db: Db, provider: Provider, log: LoopLog, intervalMs = 30_000) =>
  every(intervalMs, () => reconcileOnce(db, provider, log), error => log.error({ err: error }, 'Đối soát thanh toán lỗi'));

export const startRefunder = (db: Db, provider: Provider, log: LoopLog, intervalMs = 3000) =>
  every(intervalMs, () => sendDueRefunds({ db, provider, log }), error => log.error({ err: error }, 'Lượt tự hoàn tiền lỗi'));
