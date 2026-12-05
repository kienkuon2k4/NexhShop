import cookie from '@fastify/cookie';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { errorHandler } from './http/errors.ts';
import { catalogRoutes } from './modules/catalog/routes.ts';
import { financeRoutes } from './modules/finance/routes.ts';
import { googleRoutes } from './modules/identity/google.ts';
import { identityRoutes, registerAuthentication } from './modules/identity/routes.ts';
import * as catalog from './modules/catalog/repository.ts';
import { createContentChecker, type ContentChecker } from './modules/moderation/checker.ts';
import { moderationRoutes } from './modules/moderation/routes.ts';
import * as reviews from './modules/reviews/repository.ts';
import { reviewRoutes } from './modules/reviews/routes.ts';
import { supportRoutes } from './modules/support/routes.ts';
import { LoginThrottle, SessionStore } from './modules/identity/sessions.ts';
import { orderingRoutes } from './modules/ordering/routes.ts';
import { promotionRoutes } from './modules/promotions/routes.ts';
import { shopRoutes } from './modules/shops/routes.ts';
import type { RedisClient } from './redis.ts';

export type AppDeps = { config: Config; db: Db; redis: RedisClient; check?: ContentChecker; fetch?: typeof fetch };

export async function buildApp({ config, db, redis, check: checkOverride, fetch: fetchImpl = fetch }: AppDeps) {
  const options: FastifyServerOptions = {
    logger: config.env === 'test' ? false : { level: config.logLevel },
    // Xem TRUST_PROXY trong config.ts. request.ip dùng cho giới hạn đăng nhập.
    trustProxy: config.trustProxy === false ? false : (_address: string, hop: number) => hop < (config.trustProxy as number),
    bodyLimit: 1024 * 1024,
  };
  const app = Fastify(options);
  app.setErrorHandler(errorHandler);
  await app.register(cookie);

  const identity = {
    config,
    db,
    sessions: new SessionStore(redis, config.sessionTtlSeconds),
    throttle: new LoginThrottle(redis),
  };
  registerAuthentication(app, identity);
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

  await app.register(async scope => identityRoutes(scope, identity));
  await app.register(async scope => googleRoutes(scope, { ...identity, redis, fetch: fetchImpl }));
  await app.register(async scope => catalogRoutes(scope, { db, check }));
  await app.register(async scope => orderingRoutes(scope, { db }));
  await app.register(async scope => shopRoutes(scope, { db }));
  await app.register(async scope => promotionRoutes(scope, { db }));
  await app.register(async scope => financeRoutes(scope, { db }));
  await app.register(async scope => reviewRoutes(scope, { db, check }));
  await app.register(async scope => supportRoutes(scope, { db }));
  // Nội dung được duyệt do module sở hữu đăng lên.
  await app.register(async scope => moderationRoutes(scope, {
    db,
    apply: {
      product: entry => catalog.publishApproved(db, entry),
      review: entry => reviews.publishApproved(db, entry),
    },
  }));
  return app;
}
