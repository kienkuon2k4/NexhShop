import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORE_HOST: z.string().default('0.0.0.0'),
  CORE_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(7 * 24 * 3600),
  // Bật khi phục vụ qua HTTPS. Mặc định bật ở production.
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  // Số proxy tin cậy đứng trước core (ghi đè X-Forwarded-For), hoặc 'false'.
  // Mặc định false: rewrite /api/v1 của Next.js chuyển nguyên X-Forwarded-For do client tự gửi,
  // tin header đó thì kẻ tấn công đổi IP giả để né giới hạn đăng nhập.
  TRUST_PROXY: z.union([z.literal('false'), z.coerce.number().int().min(1)]).default('false'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  sessionTtlSeconds: number;
  cookieSecure: boolean;
  trustProxy: false | number;
  logLevel: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình core không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  return {
    env: c.NODE_ENV,
    host: c.CORE_HOST,
    port: c.CORE_PORT,
    databaseUrl: c.DATABASE_URL,
    redisUrl: c.REDIS_URL,
    sessionTtlSeconds: c.SESSION_TTL_SECONDS,
    cookieSecure: c.COOKIE_SECURE ? c.COOKIE_SECURE === 'true' : c.NODE_ENV === 'production',
    trustProxy: c.TRUST_PROXY === 'false' ? false : c.TRUST_PROXY,
    logLevel: c.LOG_LEVEL,
  };
}
