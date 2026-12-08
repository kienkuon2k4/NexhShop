import { createDb, ensureDatabase, type Db } from '@nextshop/platform/db';
import { createRedis, type RedisClient } from '@nextshop/platform/redis';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { migrate } from '../src/data/db.ts';

// Test chạy với Postgres và Redis thật (npm run infra:up), trên database và Redis db riêng để không đụng dữ liệu dev.
const TEST_DATABASE_URL = process.env.TEST_IDENTITY_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_identity_test';
const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

export async function createTestContext(options: { config?: Partial<Config>; fetch?: typeof fetch } = {}) {
  await ensureDatabase(TEST_DATABASE_URL);
  const config: Config = {
    ...loadConfig({ NODE_ENV: 'test' }),
    databaseUrl: TEST_DATABASE_URL,
    redisUrl: TEST_REDIS_URL,
    // Test gọi thẳng identity, không qua gateway: không tin X-Forwarded-For của request.
    trustProxy: false,
    ...options.config,
  };
  const db: Db = createDb(config.databaseUrl);
  await migrate(db);
  const redis: RedisClient = await createRedis(config.redisUrl, { wait: true });
  const app = await buildApp({ config, db, redis, fetch: options.fetch });

  return {
    app,
    db,
    redis,
    config,
    async reset() {
      await db.query(`TRUNCATE identity.users, identity.user_emails, identity.shipping_addresses, messaging.inbox CASCADE`);
      await redis.flushDb();
    },
    async close() {
      await app.close();
      await db.end();
      redis.destroy();
    },
  };
}

/** Lấy cookie phiên từ response để gửi kèm request sau. */
export function sessionCookie(response: { cookies: Array<{ name: string; value: string }> }) {
  const cookie = response.cookies.find(c => c.name === 'nextshop_session');
  if (!cookie) throw new Error('Response không set cookie phiên');
  return { nextshop_session: cookie.value };
}
