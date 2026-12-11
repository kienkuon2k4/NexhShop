import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORE_HOST: z.string().default('0.0.0.0'),
  CORE_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().default('postgres://nextshop:nextshop@localhost:5432/nextshop'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  RABBITMQ_URL: z.string().default('amqp://nextshop:nextshop@localhost:5672'),
  // Service identity (mạng nội bộ): JWKS để xác minh token, API nội bộ để tra người dùng và địa chỉ.
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  // Service media (mạng nội bộ): đọc ảnh sản phẩm đã tải lên để kiểm duyệt AI.
  MEDIA_URL: z.url().default('http://localhost:4400'),
  // Tiền tố URL ảnh công khai, phải giống của service media: ảnh đánh giá chỉ nhận ảnh từ đó.
  MEDIA_PUBLIC_URL: z.string().default('/api/v1/media/files'),
  // Khóa cho API nội bộ (/internal/*) giữa các service. Bắt buộc ở production.
  INTERNAL_API_KEY: z.string().trim().optional(),
  // Kiểm duyệt nội dung bằng OpenAI; bỏ trống thì dùng bộ lọc từ khóa nội bộ.
  OPENAI_API_KEY: z.string().trim().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  rabbitmqUrl: string;
  identityUrl: string;
  mediaUrl: string;
  mediaPublicUrl: string;
  internalApiKey: string;
  logLevel: string;
  openaiApiKey: string | null;
};

export const DEV_INTERNAL_API_KEY = 'dev-internal-key';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Cấu hình core không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && !c.INTERNAL_API_KEY) {
    throw new Error('Cấu hình core không hợp lệ: production phải đặt INTERNAL_API_KEY.');
  }
  return {
    env: c.NODE_ENV,
    host: c.CORE_HOST,
    port: c.CORE_PORT,
    databaseUrl: c.DATABASE_URL,
    redisUrl: c.REDIS_URL,
    rabbitmqUrl: c.RABBITMQ_URL,
    identityUrl: c.IDENTITY_URL.replace(/\/+$/, ''),
    mediaUrl: c.MEDIA_URL.replace(/\/+$/, ''),
    mediaPublicUrl: c.MEDIA_PUBLIC_URL.replace(/\/+$/, ''),
    internalApiKey: c.INTERNAL_API_KEY || DEV_INTERNAL_API_KEY,
    logLevel: c.LOG_LEVEL,
    openaiApiKey: c.OPENAI_API_KEY || null,
  };
}
