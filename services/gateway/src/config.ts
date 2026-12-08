import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  GATEWAY_HOST: z.string().default('0.0.0.0'),
  GATEWAY_PORT: z.coerce.number().int().positive().default(8080),
  // Địa chỉ nội bộ của các service phía sau.
  CORE_URL: z.url().default('http://localhost:4000'),
  ORDERING_URL: z.url().default('http://localhost:4200'),
  SEARCH_URL: z.url().default('http://localhost:4300'),
  MEDIA_URL: z.url().default('http://localhost:4400'),
  PAYMENT_URL: z.url().default('http://localhost:4500'),
  NOTIFICATION_URL: z.url().default('http://localhost:4600'),
  CHAT_URL: z.url().default('http://localhost:4700'),
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // Khóa cho API nội bộ (/internal/*) giữa các service. Bắt buộc ở production.
  INTERNAL_API_KEY: z.string().trim().optional(),
  // Số proxy tin cậy đứng trước gateway (để lấy IP thật từ X-Forwarded-For), hoặc 'false'.
  // Mặc định 1: server Next.js chuyển tiếp /api/v1/* của trình duyệt tới gateway.
  GATEWAY_TRUST_PROXY: z.union([z.literal('false'), z.coerce.number().int().min(1)]).default(1),
  // Giới hạn số request mỗi IP trong 1 phút: chung, và riêng cho đăng nhập/đăng ký/OTP.
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(600),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  // Thời gian chờ service trả lời trước khi báo 503.
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  coreUrl: string;
  orderingUrl: string;
  searchUrl: string;
  mediaUrl: string;
  paymentUrl: string;
  notificationUrl: string;
  chatUrl: string;
  identityUrl: string;
  redisUrl: string;
  internalApiKey: string;
  trustProxy: false | number;
  rateLimitPerMinute: number;
  authRateLimitPerMinute: number;
  upstreamTimeoutMs: number;
  logLevel: string;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình gateway không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình gateway không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.GATEWAY_HOST,
    port: c.GATEWAY_PORT,
    coreUrl: c.CORE_URL.replace(/\/+$/, ''),
    orderingUrl: c.ORDERING_URL.replace(/\/+$/, ''),
    searchUrl: c.SEARCH_URL.replace(/\/+$/, ''),
    mediaUrl: c.MEDIA_URL.replace(/\/+$/, ''),
    paymentUrl: c.PAYMENT_URL.replace(/\/+$/, ''),
    notificationUrl: c.NOTIFICATION_URL.replace(/\/+$/, ''),
    chatUrl: c.CHAT_URL.replace(/\/+$/, ''),
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    redisUrl: c.REDIS_URL,
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    trustProxy: c.GATEWAY_TRUST_PROXY === 'false' ? false : c.GATEWAY_TRUST_PROXY,
    rateLimitPerMinute: c.RATE_LIMIT_PER_MINUTE,
    authRateLimitPerMinute: c.AUTH_RATE_LIMIT_PER_MINUTE,
    upstreamTimeoutMs: c.UPSTREAM_TIMEOUT_MS,
    logLevel: c.LOG_LEVEL,
  };
}
