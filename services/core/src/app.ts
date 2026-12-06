import Fastify from 'fastify';
import { registerJwtAuthentication, remoteKeySet, type KeySet } from '@nextshop/platform/auth';
import { createInternalClient } from '@nextshop/platform/internal';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { errorHandler } from './http/errors.ts';
import { catalogRoutes } from './modules/catalog/routes.ts';
import { financeRoutes } from './modules/finance/routes.ts';
import * as catalog from './modules/catalog/repository.ts';
import { createContentChecker, type ContentChecker } from './modules/moderation/checker.ts';
import { moderationRoutes } from './modules/moderation/routes.ts';
import * as reviews from './modules/reviews/repository.ts';
import { reviewRoutes } from './modules/reviews/routes.ts';
import { supportRoutes } from './modules/support/routes.ts';
import { orderingRoutes } from './modules/ordering/routes.ts';
import { promotionRoutes } from './modules/promotions/routes.ts';
import { shopRoutes } from './modules/shops/routes.ts';
import type { RedisClient } from './redis.ts';
import { httpUserDirectory, type UserDirectory } from './users.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  redis: RedisClient;
  check?: ContentChecker;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  /** Tra người dùng; mặc định gọi API nội bộ của identity. */
  users?: UserDirectory;
};

/**
 * Core: danh mục, đơn hàng, shop, marketing, đánh giá, kiểm duyệt, hỗ trợ.
 * Không đọc cookie phiên: người dùng đến từ token nội bộ do gateway gắn (xem packages/platform/src/auth.ts).
 */
export async function buildApp({ config, db, redis, check: checkOverride, keySet, users: usersOverride }: AppDeps) {
  const app = Fastify({
    logger: config.env === 'test' ? false : { level: config.logLevel },
    bodyLimit: 1024 * 1024,
  });
  app.setErrorHandler(errorHandler);
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));

  const users = usersOverride ?? httpUserDirectory(createInternalClient({
    name: 'tài khoản', baseUrl: config.identityUrl, key: config.internalApiKey,
  }));
  const check = checkOverride ?? createContentChecker(config.openaiApiKey, app.log);

  app.get('/health', async (_request, reply) => {
    const checks = await Promise.allSettled([db.query('SELECT 1'), redis.ping()]);
    const ok = checks.every(check => check.status === 'fulfilled');
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded',
      postgres: checks[0].status === 'fulfilled' ? 'up' : 'down',
      redis: checks[1].status === 'fulfilled' ? 'up' : 'down',
    });
  });

  await app.register(async scope => catalogRoutes(scope, { db, check }));
  await app.register(async scope => orderingRoutes(scope, { db, users }));
  await app.register(async scope => shopRoutes(scope, { db, users }));
  await app.register(async scope => promotionRoutes(scope, { db }));
  await app.register(async scope => financeRoutes(scope, { db }));
  await app.register(async scope => reviewRoutes(scope, { db, check }));
  await app.register(async scope => supportRoutes(scope, { db, users }));
  // Nội dung được duyệt do module sở hữu đăng lên.
  await app.register(async scope => moderationRoutes(scope, {
    db,
    users,
    apply: {
      product: entry => catalog.publishApproved(db, users, entry),
      review: entry => reviews.publishApproved(db, entry),
    },
  }));
  return app;
}
