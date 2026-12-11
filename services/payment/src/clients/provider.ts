import type { Config } from '../config.ts';
import type { RefundAccount } from '@nextshop/contracts';
import { PayosClient, type PayosPayout } from './payos.ts';
import { buildVietQr } from '../domain/vietqr.ts';

export type LinkInfo = {
  bankBin: string; accountNumber: string; accountName: string; qrCode: string;
  checkoutUrl: string | null; paymentLinkId: string | null;
};

export type RefundRequest = {
  /** Mã lệnh: gọi lại cùng mã (thử lại, hỏi kết quả) không hoàn lần hai. */
  id: string;
  amount: number;
  description: string;
  /** Tài khoản nhận; null khi hoàn về thẻ. */
  account: RefundAccount | null;
};
/** Đã hoàn xong / cổng đang xử lý, hỏi lại sau / cổng từ chối hẳn (chắc chắn chưa chi). */
export type RefundResult = { state: 'DONE'; reference: string } | { state: 'PENDING' } | { state: 'FAILED'; error: string };

/** Cổng nhận tiền chuyển khoản. Webhook của mọi cổng dùng định dạng và cách ký của payOS. */
export type Provider = {
  name: 'sandbox' | 'payos';
  checksumKey: string;
  createLink(intent: { orderCode: number; amount: number; description: string; dueAt: Date }): Promise<LinkInfo>;
  /** Số tiền cổng đã ghi nhận cho mã đơn (để đối soát khi lỡ webhook); null: cổng không hỗ trợ hỏi lại. */
  reportedPaid(orderCode: number): Promise<number | null>;
  cancel(orderCode: number): Promise<void>;
  /** Cổng tự hoàn được tiền về đâu. Không có trong danh sách thì quản trị viên hoàn tay. */
  refundsTo: readonly ('BANK' | 'CARD')[];
  /** Hoàn tiền, hoặc hỏi kết quả lần hoàn trước cùng mã. Ném lỗi khi chưa rõ kết quả (thử lại sau). */
  refund(request: RefundRequest): Promise<RefundResult>;
};

/** Sandbox: tự sinh mã VietQR tới tài khoản cấu hình; tiền "về" khi người mua bấm giả lập (webhook ký giống payOS). */
function sandboxProvider(config: Config): Provider {
  const { bin, accountNumber, accountName } = config.sandboxAccount;
  return {
    name: 'sandbox',
    checksumKey: config.payos.checksumKey,
    async createLink({ amount, description }) {
      return {
        bankBin: bin, accountNumber, accountName, qrCode: buildVietQr({ bin, accountNumber, amount, description }),
        checkoutUrl: null, paymentLinkId: null,
      };
    },
    async reportedPaid() { return null; },
    async cancel() {},
    // Thẻ cũng là giả lập nên hoàn về thẻ được.
    refundsTo: ['BANK', 'CARD'],
    async refund({ id }) { return { state: 'DONE', reference: `SBX-${id.slice(0, 8)}` }; },
  };
}

/** Kết quả của một lệnh chi hộ payOS (mỗi lệnh một giao dịch). */
function payoutResult({ id, approvalState, transactions: [transaction] }: PayosPayout): RefundResult {
  if (transaction?.state === 'SUCCEEDED') return { state: 'DONE', reference: transaction.reference ?? id };
  if (['REJECTED', 'CANCELLED', 'FAILED'].includes(approvalState) || ['FAILED', 'CANCELLED', 'REVERSED'].includes(transaction?.state ?? '')) {
    return { state: 'FAILED', error: transaction?.errorMessage ?? `payOS không chi được (${transaction?.state ?? approvalState}).` };
  }
  return { state: 'PENDING' };
}

function payosProvider(config: Config, fetchImpl?: typeof fetch): Provider {
  const client = new PayosClient(config.payos, fetchImpl);
  const payouts = config.payout && new PayosClient(config.payout, fetchImpl);
  return {
    name: 'payos',
    checksumKey: config.payos.checksumKey,
    async createLink({ orderCode, amount, description, dueAt }) {
      const link = await client.createLink({
        orderCode, amount, description, returnUrl: config.returnUrl, cancelUrl: config.returnUrl,
        expiredAt: Math.floor(dueAt.getTime() / 1000),
      });
      return {
        bankBin: link.bin, accountNumber: link.accountNumber, accountName: link.accountName, qrCode: link.qrCode,
        checkoutUrl: link.checkoutUrl, paymentLinkId: link.paymentLinkId,
      };
    },
    async reportedPaid(orderCode) {
      return (await client.getLink(orderCode)).amountPaid;
    },
    async cancel(orderCode) {
      await client.cancelLink(orderCode, 'Quá hạn thanh toán');
    },
    // Thẻ đang là cổng giả lập, không có tiền thật để payOS hoàn.
    refundsTo: payouts ? ['BANK'] : [],
    async refund({ id, amount, description, account }) {
      if (!payouts || !account) return { state: 'FAILED', error: 'Chưa cấu hình kênh chi hộ payOS.' };
      return payoutResult(await payouts.findPayout(id) ?? await payouts.createPayout({
        referenceId: id, amount, description, toBin: account.bankBin, toAccountNumber: account.accountNumber,
      }));
    },
  };
}

export function createProvider(config: Config, fetchImpl?: typeof fetch): Provider {
  return config.provider === 'payos' ? payosProvider(config, fetchImpl) : sandboxProvider(config);
}
