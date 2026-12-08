import type { Config } from '../config.ts';
import { PayosClient } from './payos.ts';
import { buildVietQr } from '../domain/vietqr.ts';

export type LinkInfo = {
  bankBin: string; accountNumber: string; accountName: string; qrCode: string;
  checkoutUrl: string | null; paymentLinkId: string | null;
};

/** Cổng nhận tiền chuyển khoản. Webhook của mọi cổng dùng định dạng và cách ký của payOS. */
export type Provider = {
  name: 'sandbox' | 'payos';
  checksumKey: string;
  createLink(intent: { orderCode: number; amount: number; description: string; dueAt: Date }): Promise<LinkInfo>;
  /** Số tiền cổng đã ghi nhận cho mã đơn (để đối soát khi lỡ webhook); null: cổng không hỗ trợ hỏi lại. */
  reportedPaid(orderCode: number): Promise<number | null>;
  cancel(orderCode: number): Promise<void>;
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
  };
}

function payosProvider(config: Config, fetchImpl?: typeof fetch): Provider {
  const client = new PayosClient(config.payos, fetchImpl);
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
  };
}

export function createProvider(config: Config, fetchImpl?: typeof fetch): Provider {
  return config.provider === 'payos' ? payosProvider(config, fetchImpl) : sandboxProvider(config);
}
