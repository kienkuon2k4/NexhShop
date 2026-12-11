import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NOTIFICATION_HOST: z.string().default('0.0.0.0'),
  NOTIFICATION_PORT: z.coerce.number().int().positive().default(4600),
  NOTIFICATION_DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop_notification'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  // Service identity: JWKS để xác minh token, API nội bộ để lấy email người nhận.
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  INTERNAL_API_KEY: z.string().trim().optional(),
  // Gửi email qua Resend; bỏ trống thì không gửi (email được ghi SKIPPED).
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().default('NextShop <no-reply@nextshop.vn>'),
  // Hộp thư thử (Mailpit): có đặt thì mọi email vào đây thay vì gửi ra ngoài, trừ người nhận trong EMAIL_REAL_RECIPIENTS.
  MAIL_CATCHER_URL: z.preprocess(value => value || undefined, z.url().optional()),
  // Các email (cách nhau bằng dấu phẩy) vẫn được gửi thật qua Resend khi đang dùng hộp thư thử.
  EMAIL_REAL_RECIPIENTS: z.string().default('').transform(value =>
    value.split(',').map(email => email.trim().toLowerCase()).filter(Boolean)),
  // Địa chỉ web để gắn link trong email.
  WEB_URL: z.url().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  rabbitmqUrl: string;
  identityUrl: string;
  internalApiKey: string;
  resendApiKey: string | null;
  emailFrom: string;
  mailCatcherUrl: string | null;
  emailRealRecipients: string[];
  webUrl: string;
  logLevel: string;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Cấu hình notification không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình notification không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.NOTIFICATION_HOST,
    port: c.NOTIFICATION_PORT,
    databaseUrl: c.NOTIFICATION_DATABASE_URL,
    rabbitmqUrl: c.RABBITMQ_URL,
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    resendApiKey: c.RESEND_API_KEY || null,
    emailFrom: c.EMAIL_FROM,
    mailCatcherUrl: c.MAIL_CATCHER_URL?.replace(/\/+$/, '') ?? null,
    emailRealRecipients: c.EMAIL_REAL_RECIPIENTS,
    webUrl: c.WEB_URL.replace(/\/+$/, ''),
    logLevel: c.LOG_LEVEL,
  };
}
