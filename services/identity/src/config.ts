import { z } from 'zod';

// Các service cùng đọc file .env ở thư mục gốc nên biến riêng của identity có tiền tố IDENTITY_.
const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  IDENTITY_HOST: z.string().default('0.0.0.0'),
  IDENTITY_PORT: z.coerce.number().int().positive().default(4100),
  IDENTITY_DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop_identity'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(7 * 24 * 3600),
  // Thời hạn token nội bộ gateway gắn vào request gửi xuống service.
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(10).max(900).default(60),
  // Khóa ký token (PKCS#8 PEM, EC P-256). Bỏ trống: tạo khóa và lưu trong database của identity.
  JWT_PRIVATE_KEY: z.string().trim().optional(),
  // Khóa cho API nội bộ (/internal/*) giữa các service. Bắt buộc ở production.
  INTERNAL_API_KEY: z.string().trim().optional(),
  // Bật khi phục vụ qua HTTPS. Mặc định bật ở production.
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  // Số proxy tin cậy đứng trước identity (ghi đè X-Forwarded-For), hoặc 'false'.
  // Mặc định 1: gateway đặt X-Forwarded-For bằng IP thật của client. Không mở cổng identity ra ngoài.
  IDENTITY_TRUST_PROXY: z.union([z.literal('false'), z.coerce.number().int().min(1)]).default(1),
  // Đăng nhập Google + OTP. GOOGLE_AUTH_ORIGIN: origin công khai của web (callback đi qua /api/v1 của web).
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  GOOGLE_AUTH_ORIGIN: z.url().default('http://localhost:3000'),
  // Gửi mã OTP qua email bằng Resend.
  RESEND_API_KEY: z.string().trim().optional(),
  OTP_FROM_EMAIL: z.string().trim().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  rabbitmqUrl: string;
  sessionTtlSeconds: number;
  accessTokenTtlSeconds: number;
  jwtPrivateKey: string | null;
  internalApiKey: string;
  cookieSecure: boolean;
  trustProxy: false | number;
  logLevel: string;
  google: { clientId: string; clientSecret: string } | null;
  publicOrigin: string;
  otpEmail: { apiKey: string; from: string } | null;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình identity không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình identity không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.IDENTITY_HOST,
    port: c.IDENTITY_PORT,
    databaseUrl: c.IDENTITY_DATABASE_URL,
    redisUrl: c.REDIS_URL,
    rabbitmqUrl: c.RABBITMQ_URL,
    sessionTtlSeconds: c.SESSION_TTL_SECONDS,
    accessTokenTtlSeconds: c.ACCESS_TOKEN_TTL_SECONDS,
    jwtPrivateKey: c.JWT_PRIVATE_KEY?.replaceAll('\\n', '\n') || null,
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    cookieSecure: c.COOKIE_SECURE ? c.COOKIE_SECURE === 'true' : c.NODE_ENV === 'production',
    trustProxy: c.IDENTITY_TRUST_PROXY === 'false' ? false : c.IDENTITY_TRUST_PROXY,
    logLevel: c.LOG_LEVEL,
    google: c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET
      ? { clientId: c.GOOGLE_CLIENT_ID, clientSecret: c.GOOGLE_CLIENT_SECRET } : null,
    publicOrigin: new URL(c.GOOGLE_AUTH_ORIGIN).origin,
    otpEmail: c.RESEND_API_KEY && c.OTP_FROM_EMAIL ? { apiKey: c.RESEND_API_KEY, from: c.OTP_FROM_EMAIL } : null,
  };
}
