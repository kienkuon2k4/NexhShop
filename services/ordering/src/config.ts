import { z } from 'zod';

// Các service cùng đọc file .env ở thư mục gốc nên biến riêng của ordering có tiền tố ORDERING_.
const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  ORDERING_HOST: z.string().default('0.0.0.0'),
  ORDERING_PORT: z.coerce.number().int().positive().default(4200),
  ORDERING_DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop_ordering'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  // Redis: cổng suất flash sale (khóa tiền tố ordering:).
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // Service identity: JWKS để xác minh token, API nội bộ để lấy địa chỉ nhận hàng.
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  // Khóa cho API nội bộ (/internal/*) giữa các service. Bắt buộc ở production.
  INTERNAL_API_KEY: z.string().trim().optional(),
  // Đơn trả trước (VietQR, thẻ) không thanh toán trong thời gian này thì tự hủy và trả hàng về kho.
  PAYMENT_TIMEOUT_MINUTES: z.coerce.number().positive().default(15),
  // NextShip giả lập: đơn vị vận chuyển cho demo, hành trình tự chạy. Mặc định bật, trừ production.
  SHIPPING_SANDBOX: z.enum(['true', 'false']).optional(),
  SHIPPING_SANDBOX_STEP_SECONDS: z.coerce.number().positive().default(20),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  rabbitmqUrl: string;
  redisUrl: string;
  identityUrl: string;
  internalApiKey: string;
  paymentTimeoutMs: number;
  /** NextShip giả lập; null: tắt. */
  shippingSandbox: { stepMs: number } | null;
  logLevel: string;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình ordering không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình ordering không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.ORDERING_HOST,
    port: c.ORDERING_PORT,
    databaseUrl: c.ORDERING_DATABASE_URL,
    rabbitmqUrl: c.RABBITMQ_URL,
    redisUrl: c.REDIS_URL,
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    paymentTimeoutMs: Math.round(c.PAYMENT_TIMEOUT_MINUTES * 60_000),
    shippingSandbox: (c.SHIPPING_SANDBOX ?? (c.NODE_ENV === 'production' ? 'false' : 'true')) === 'true'
      ? { stepMs: Math.round(c.SHIPPING_SANDBOX_STEP_SECONDS * 1_000) } : null,
    logLevel: c.LOG_LEVEL,
  };
}
