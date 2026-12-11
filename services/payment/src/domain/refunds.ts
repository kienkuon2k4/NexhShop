import type { Db } from '@nextshop/platform/db';
import type { Provider } from '../clients/provider.ts';
import { accountOf, claimDueRefunds, completeRefund, handOverRefund, retryRefund } from '../data/refunds.ts';

type Log = { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };

const MAX_ATTEMPTS = 8;
const LEASE_MS = 5 * 60_000;
/** 30 giây, 1 phút, 2 phút... (tổng khoảng 1 giờ qua 8 lần). */
const backoffMs = (attempts: number) => 30_000 * 2 ** (attempts - 1);

/**
 * Tự hoàn một lượt các khoản đến hạn. Mỗi lần thử dùng lại mã của khoản hoàn nên cổng không chi hai lần. Cổng từ chối,
 * hoặc thử mãi chưa xong, thì chuyển quản trị viên. Trả về số khoản đã xử lý.
 */
export async function sendDueRefunds({ db, provider, log, batch = 10 }: { db: Db; provider: Provider; log: Log; batch?: number }) {
  const rows = await claimDueRefunds(db, batch, LEASE_MS);
  for (const row of rows) {
    let waiting: string;
    try {
      const result = await provider.refund({
        id: row.id, amount: Number(row.amount), account: accountOf(row),
        // Ngân hàng chỉ nhận nội dung ngắn, không dấu.
        description: `Hoan tien ${row.order_number.replace(/[^0-9A-Za-z]/g, '')}`.slice(0, 25),
      });
      if (result.state === 'DONE') {
        await completeRefund(db, row.id, result.reference);
        log.info({ refundId: row.id, orderNumber: row.order_number, reference: result.reference }, 'Đã tự hoàn tiền');
        continue;
      }
      if (result.state === 'FAILED') {
        await handOverRefund(db, row.id, result.error);
        log.warn({ refundId: row.id, error: result.error }, 'Không tự hoàn được tiền');
        continue;
      }
      waiting = 'Cổng thanh toán đang xử lý.';
    } catch (error) {
      waiting = error instanceof Error ? error.message : String(error);
      log.warn({ refundId: row.id, error: waiting }, 'Tự hoàn tiền lỗi');
    }
    if (row.attempts < MAX_ATTEMPTS) await retryRefund(db, row.id, backoffMs(row.attempts), waiting);
    else await handOverRefund(db, row.id, `Chưa rõ cổng đã chuyển tiền hay chưa, hãy kiểm tra ở cổng trước khi hoàn tay. ${waiting}`);
  }
  return rows.length;
}
