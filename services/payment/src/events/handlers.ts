import {
  ORDER_REFUND_REQUIRED, PAYMENT_REFUND_REQUIRED, PAYMENT_REQUESTED, orderRefundRequiredPayloadSchema,
  paymentRefundRequiredPayloadSchema, paymentRequestedPayloadSchema,
} from '@nextshop/contracts';
import type { Db } from '@nextshop/platform/db';
import type { EventHandler } from '@nextshop/platform/messaging';
import type { Provider } from '../clients/provider.ts';
import * as repo from '../data/repository.ts';

type Log = { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };

/** Sự kiện từ ordering. Cổng tạm lỗi khi tạo link thì handler ném 503: consumer thử lại. */
export function paymentHandlers(provider: Provider): Record<string, EventHandler> {
  return {
    [PAYMENT_REQUESTED]: async (event, client) => {
      await repo.createIntent(client, paymentRequestedPayloadSchema.parse(event.payload), provider);
    },
    [PAYMENT_REFUND_REQUIRED]: async (event, client) => {
      const { checkoutId, reason } = paymentRefundRequiredPayloadSchema.parse(event.payload);
      await repo.markRefundRequired(client, checkoutId, reason);
    },
    [ORDER_REFUND_REQUIRED]: async (event, client) => {
      await repo.addRefund(client, orderRefundRequiredPayloadSchema.parse(event.payload));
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

export function startReconciler(db: Db, provider: Provider, log: Log & { error: (obj: object, msg: string) => void },
  intervalMs = 30_000) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await reconcileOnce(db, provider, log);
    } catch (error) {
      log.error({ err: error }, 'Đối soát thanh toán lỗi');
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref();
  return { close: () => clearInterval(timer) };
}
