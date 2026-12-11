import { registerJwtAuthentication, remoteKeySet, type KeySet } from '@nextshop/platform/auth';
import { createInternalClient } from '@nextshop/platform/internal';
import type { Config } from './config.ts';
import type { Db } from './data/db.ts';
import { createServiceApp } from '@nextshop/platform/service';
import { internalRoutes } from './http/internal.ts';
import { catalogRoutes } from './modules/catalog/routes.ts';
import { financeRoutes } from './modules/finance/routes.ts';
import * as catalog from './modules/catalog/repository.ts';
import { createContentChecker, createImageResolver, type ContentChecker } from './modules/moderation/checker.ts';
import { moderationRoutes } from './modules/moderation/routes.ts';
import * as reviews from './modules/reviews/repository.ts';
import { reviewRoutes } from './modules/reviews/routes.ts';
import { promotionRoutes } from './modules/promotions/routes.ts';
import { shoppingRoutes } from './modules/shopping/routes.ts';
import { shopRoutes } from './modules/shops/routes.ts';
import type { RedisClient } from './data/redis.ts';
import { httpUserDirectory, type UserDirectory } from './clients/users.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  redis: RedisClient;
  check?: ContentChecker;
  /** Có kiểm duyệt AI chạy nền cho sản phẩm không; mặc định: có khi có khóa OpenAI. */
  aiReview?: boolean;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  /** Tra người dùng; mặc định gọi API nội bộ của identity. */
  users?: UserDirectory;
};

/**
 * Core: danh mục và tồn kho, shop, marketing, đánh giá, kiểm duyệt, giỏ hàng và sản phẩm yêu thích.
 * Đơn hàng thuộc service ordering; core giữ hàng cho đơn qua sự kiện (modules/inventory).
 * Không đọc cookie phiên: người dùng đến từ token nội bộ do gateway gắn (xem packages/platform/src/auth.ts).
 */
export async function buildApp({
  config, db, redis, check: checkOverride, aiReview = !!config.openaiApiKey, keySet, users: usersOverride,
}: AppDeps) {
  const app = createServiceApp({ name: 'core', env: config.env, logLevel: config.logLevel, bodyLimit: 1024 * 1024 });
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));

  const users = usersOverride ?? httpUserDirectory(createInternalClient({
    name: 'tài khoản', baseUrl: config.identityUrl, key: config.internalApiKey,
  }));
  const check = checkOverride ?? createContentChecker(config.openaiApiKey, app.log, fetch, createImageResolver(config.mediaUrl));

  app.get('/health', async (_request, reply) => {
    const checks = await Promise.allSettled([db.query('SELECT 1'), redis.ping()]);
    const ok = checks.every(check => check.status === 'fulfilled');
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded',
      postgres: checks[0].status === 'fulfilled' ? 'up' : 'down',
      redis: checks[1].status === 'fulfilled' ? 'up' : 'down',
    });
  });

  await app.register(async scope => catalogRoutes(scope, { db, aiReview }));
  await app.register(async scope => internalRoutes(scope, { db, internalApiKey: config.internalApiKey }));
  await app.register(async scope => shopRoutes(scope, { db, users }));
  await app.register(async scope => promotionRoutes(scope, { db }));
  await app.register(async scope => shoppingRoutes(scope, { db }));
  await app.register(async scope => financeRoutes(scope, { db }));
  await app.register(async scope => reviewRoutes(scope, { db, check, mediaPublicUrl: config.mediaPublicUrl }));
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
