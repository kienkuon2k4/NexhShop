import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MEDIA_HOST: z.string().default('0.0.0.0'),
  MEDIA_PORT: z.coerce.number().int().positive().default(4400),
  // Kho lưu trữ chuẩn S3 (SeaweedFS khi dev, S3/MinIO/R2 khi chạy thật).
  // S3_ENDPOINT: địa chỉ service dùng; S3_PUBLIC_ENDPOINT: địa chỉ trình duyệt dùng để PUT ảnh (presigned URL).
  S3_ENDPOINT: z.url().default('http://localhost:8333'),
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default('nextshop'),
  S3_SECRET_KEY: z.string().default('nextshop-secret'),
  S3_BUCKET: z.string().regex(/^[a-z0-9.-]{3,63}$/).default('nextshop-media'),
  // Tiền tố URL công khai của ảnh. Mặc định ảnh được service media phát lại qua gateway (/media/files/...);
  // khi có CDN trỏ vào bucket thì đặt địa chỉ CDN ở đây.
  MEDIA_PUBLIC_URL: z.string().default('/api/v1/media/files'),
  IDENTITY_URL: z.url().default('http://localhost:4100'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  host: string;
  port: number;
  s3: { endpoint: string; publicEndpoint: string; region: string; accessKey: string; secretKey: string; bucket: string };
  publicUrl: string;
  identityUrl: string;
  logLevel: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Cấu hình media không hợp lệ:\n${z.prettifyError(parsed.error)}`);
  const c = parsed.data;
  if (c.NODE_ENV === 'production' && (!env.S3_ACCESS_KEY || !env.S3_SECRET_KEY)) {
    throw new Error('Cấu hình media không hợp lệ: production phải đặt S3_ACCESS_KEY và S3_SECRET_KEY.');
  }
  const trim = (url: string) => url.replace(/\/+$/, '');
  return {
    env: c.NODE_ENV,
    host: c.MEDIA_HOST,
    port: c.MEDIA_PORT,
    s3: {
      endpoint: trim(c.S3_ENDPOINT),
      publicEndpoint: trim(c.S3_PUBLIC_ENDPOINT ?? c.S3_ENDPOINT),
      region: c.S3_REGION,
      accessKey: c.S3_ACCESS_KEY,
      secretKey: c.S3_SECRET_KEY,
      bucket: c.S3_BUCKET,
    },
    publicUrl: trim(c.MEDIA_PUBLIC_URL),
    identityUrl: trim(c.IDENTITY_URL),
    logLevel: c.LOG_LEVEL,
  };
}
