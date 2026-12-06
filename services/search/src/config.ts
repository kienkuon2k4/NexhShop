import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SEARCH_HOST: z.string().default('0.0.0.0'),
  SEARCH_PORT: z.coerce.number().int().positive().default(4300),
  MEILI_URL: z.url().default('http://localhost:7700'),
  // Khóa master của Meilisearch. Bắt buộc ở production.
  MEILI_MASTER_KEY: z.string().trim().optional(),
  MEILI_INDEX: z.string().regex(/^[A-Za-z0-9_-]+$/).default('products'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  CORE_URL: z.url().default('http://localhost:4000'),
  // Khóa cho API nội bộ (/internal/*) giữa các service. Bắt buộc ở production.
  INTERNAL_API_KEY: z.string().trim().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  meiliUrl: string;
  meiliKey: string;
  index: string;
  rabbitmqUrl: string;
  coreUrl: string;
  internalApiKey: string;
  logLevel: string;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';
export const DEV_MEILI_KEY = 'dev-meili-master-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Cấu hình search không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && (!c.INTERNAL_API_KEY || !c.MEILI_MASTER_KEY)) {
    throw new Error('Cấu hình search không hợp lệ: production phải đặt INTERNAL_API_KEY và MEILI_MASTER_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.SEARCH_HOST,
    port: c.SEARCH_PORT,
    meiliUrl: c.MEILI_URL.replace(/\/+$/, ''),
    meiliKey: c.MEILI_MASTER_KEY || DEV_MEILI_KEY,
    index: c.MEILI_INDEX,
    rabbitmqUrl: c.RABBITMQ_URL,
    coreUrl: c.CORE_URL.replace(/\/+$/, ''),
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    logLevel: c.LOG_LEVEL,
  };
}
