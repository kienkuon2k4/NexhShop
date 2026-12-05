import pg from 'pg';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { createDb, migrate, type Db } from '../src/db.ts';
import { createRedis, type RedisClient } from '../src/redis.ts';

// Test chạy với Postgres và Redis thật (npm run infra:up), trên DB và Redis db riêng để không đụng dữ liệu dev.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_test';
const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';

async function ensureDatabase(url: string) {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replaceAll('"', '')}"`);
  } finally {
    await client.end();
  }
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

export async function createTestContext(options: { config?: Partial<Config>; fetch?: typeof fetch } = {}) {
  await ensureDatabase(TEST_DATABASE_URL);
  const config: Config = {
    ...loadConfig({ NODE_ENV: 'test' }),
    databaseUrl: TEST_DATABASE_URL,
    redisUrl: TEST_REDIS_URL,
    ...options.config,
  };
  const db: Db = createDb(config.databaseUrl);
  await migrate(db);
  const redis: RedisClient = await createRedis(config.redisUrl);
  const app = await buildApp({ config, db, redis, fetch: options.fetch });

  return {
    app,
    db,
    redis,
    async reset() {
      await db.query(`TRUNCATE identity.users, identity.user_emails, identity.shipping_addresses, catalog.products,
        promotions.vouchers, promotions.flash_sale_requests, promotions.boosts, ordering.checkouts, ordering.orders,
        shops.shops, shops.applications, reviews.reviews, moderation.entries, support.conversations CASCADE`);
      await db.query(`UPDATE finance.settings SET commission_rate = 8`);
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
