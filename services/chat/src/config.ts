import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CHAT_HOST: z.string().default('0.0.0.0'),
  CHAT_PORT: z.coerce.number().int().positive().default(4700),
  CHAT_DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop_chat'),
  // Service identity: JWKS để xác minh token, API nội bộ để lấy tên/email người dùng.
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  // Core: tên shop của người bán (hiển thị cho quản trị viên).
  CORE_URL: z.url().default('http://localhost:4000'),
  INTERNAL_API_KEY: z.string().trim().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  identityUrl: string;
  coreUrl: string;
  internalApiKey: string;
  logLevel: string;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Cấu hình chat không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình chat không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.CHAT_HOST,
    port: c.CHAT_PORT,
    databaseUrl: c.CHAT_DATABASE_URL,
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    coreUrl: c.CORE_URL.replace(/\/+$/, ''),
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    logLevel: c.LOG_LEVEL,
  };
}
