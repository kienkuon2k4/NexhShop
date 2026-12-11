import { z } from 'zod';

// Các service cùng đọc file .env ở thư mục gốc nên biến riêng của payment có tiền tố PAYMENT_ / PAYOS_.
const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PAYMENT_HOST: z.string().default('0.0.0.0'),
  PAYMENT_PORT: z.coerce.number().int().positive().default(4500),
  PAYMENT_DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop_payment'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  // Service identity: JWKS để xác minh token người dùng.
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  // sandbox: tự sinh mã VietQR, chuyển khoản giả lập bằng nút trên web (không dùng ở production).
  // payos: tạo link thanh toán và nhận webhook của payOS (cần 3 khóa PAYOS_*).
  PAYMENT_PROVIDER: z.enum(['sandbox', 'payos']).default('sandbox'),
  // Cho phép sandbox khi NODE_ENV=production (stack Docker demo). Triển khai thật để trống và dùng payos.
  PAYMENT_ALLOW_SANDBOX: z.enum(['true', 'false']).optional(),
  PAYOS_CLIENT_ID: z.string().trim().optional(),
  PAYOS_API_KEY: z.string().trim().optional(),
  PAYOS_CHECKSUM_KEY: z.string().trim().optional(),
  PAYOS_API_URL: z.url().default('https://api-merchant.payos.vn'),
  // Trang người mua quay về sau khi thanh toán ở trang payOS.
  PAYMENT_RETURN_URL: z.url().default('http://localhost:3000/tai-khoan'),
  // Tài khoản nhận tiền của môi trường sandbox (chỉ để vẽ mã QR).
  PAYMENT_SANDBOX_BANK_BIN: z.string().regex(/^\d{6}$/).default('970422'),
  PAYMENT_SANDBOX_ACCOUNT_NUMBER: z.string().regex(/^\d{4,19}$/).default('0988888888'),
  PAYMENT_SANDBOX_ACCOUNT_NAME: z.string().default('CONG TY CP NEXTSHOP'),
  // payOS chi hộ (kênh riêng, khóa riêng): để tự hoàn tiền cho người mua. Thiếu thì quản trị viên hoàn tay.
  PAYOS_PAYOUT_CLIENT_ID: z.string().trim().optional(),
  PAYOS_PAYOUT_API_KEY: z.string().trim().optional(),
  PAYOS_PAYOUT_CHECKSUM_KEY: z.string().trim().optional(),
  // Khoản hoàn lớn hơn mức này phải có quản trị viên duyệt; 0: mọi khoản đều hoàn tay.
  PAYMENT_AUTO_REFUND_MAX: z.coerce.number().int().nonnegative().default(10_000_000),
  // Đường dẫn công khai (qua gateway) của API payment, để web lấy ảnh QR.
  PAYMENT_PUBLIC_URL: z.string().default('/api/v1/payments'),
  // Doanh thu đơn giao thành công được rút sau chừng này ngày (thời hạn trả hàng).
  PAYMENT_SETTLEMENT_HOLD_DAYS: z.coerce.number().nonnegative().default(7),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  rabbitmqUrl: string;
  identityUrl: string;
  provider: 'sandbox' | 'payos';
  payos: { clientId: string; apiKey: string; checksumKey: string; apiUrl: string };
  /** Khóa kênh chi hộ payOS; null: chưa cấu hình. */
  payout: { clientId: string; apiKey: string; checksumKey: string; apiUrl: string } | null;
  autoRefundMax: number;
  returnUrl: string;
  sandboxAccount: { bin: string; accountNumber: string; accountName: string };
  publicUrl: string;
  settlementHoldDays: number;
  logLevel: string;
};

/** Khóa ký của môi trường sandbox (webhook giả lập ký giống payOS). */
export const SANDBOX_CHECKSUM_KEY = 'sandbox-checksum-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình payment không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  if (c.PAYMENT_PROVIDER === 'payos' && !(c.PAYOS_CLIENT_ID && c.PAYOS_API_KEY && c.PAYOS_CHECKSUM_KEY)) {
    throw new Error('Cấu hình payment không hợp lệ: PAYMENT_PROVIDER=payos cần PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY.');
  }
  if (c.NODE_ENV === 'production' && c.PAYMENT_PROVIDER === 'sandbox' && c.PAYMENT_ALLOW_SANDBOX !== 'true') {
    throw new Error('Cấu hình payment không hợp lệ: production không được dùng PAYMENT_PROVIDER=sandbox '
      + '(trừ khi đặt PAYMENT_ALLOW_SANDBOX=true cho môi trường demo).');
  }
  const payout = [c.PAYOS_PAYOUT_CLIENT_ID, c.PAYOS_PAYOUT_API_KEY, c.PAYOS_PAYOUT_CHECKSUM_KEY];
  if (payout.some(Boolean) && !payout.every(Boolean)) {
    throw new Error('Cấu hình payment không hợp lệ: cần đủ PAYOS_PAYOUT_CLIENT_ID, PAYOS_PAYOUT_API_KEY, PAYOS_PAYOUT_CHECKSUM_KEY (hoặc bỏ trống cả ba).');
  }
  const payosUrl = c.PAYOS_API_URL.replace(/\/+$/, '');
  return {
    env: c.NODE_ENV,
    host: c.PAYMENT_HOST,
    port: c.PAYMENT_PORT,
    databaseUrl: c.PAYMENT_DATABASE_URL,
    rabbitmqUrl: c.RABBITMQ_URL,
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    provider: c.PAYMENT_PROVIDER,
    payos: {
      clientId: c.PAYOS_CLIENT_ID ?? '',
      apiKey: c.PAYOS_API_KEY ?? '',
      checksumKey: c.PAYMENT_PROVIDER === 'payos' ? c.PAYOS_CHECKSUM_KEY! : SANDBOX_CHECKSUM_KEY,
      apiUrl: payosUrl,
    },
    payout: payout.every(Boolean)
      ? { clientId: payout[0]!, apiKey: payout[1]!, checksumKey: payout[2]!, apiUrl: payosUrl }
      : null,
    autoRefundMax: c.PAYMENT_AUTO_REFUND_MAX,
    returnUrl: c.PAYMENT_RETURN_URL,
    sandboxAccount: {
      bin: c.PAYMENT_SANDBOX_BANK_BIN, accountNumber: c.PAYMENT_SANDBOX_ACCOUNT_NUMBER, accountName: c.PAYMENT_SANDBOX_ACCOUNT_NAME,
    },
    publicUrl: c.PAYMENT_PUBLIC_URL.replace(/\/+$/, ''),
    settlementHoldDays: c.PAYMENT_SETTLEMENT_HOLD_DAYS,
    logLevel: c.LOG_LEVEL,
  };
}
