import cookie from '@fastify/cookie';
import type { Db } from '@nextshop/platform/db';
import { createServiceApp } from '@nextshop/platform/service';
import type { RedisClient } from '@nextshop/platform/redis';
import type { Config } from './config.ts';
import { changeEmailRoutes } from './http/change-email.ts';
import { googleRoutes } from './http/google.ts';
import { passwordResetRoutes } from './http/password-reset.ts';
import { internalRoutes, jwksRoutes } from './http/internal.ts';
import { identityRoutes, registerAuthentication } from './http/routes.ts';
import { LoginThrottle, SessionStore } from './data/sessions.ts';
import { TokenIssuer } from './domain/tokens.ts';

export type AppDeps = { config: Config; db: Db; redis: RedisClient; fetch?: typeof fetch };

/** Service identity: tài khoản, phiên đăng nhập, sổ địa chỉ, đăng nhập Google, và ký token nội bộ. */
export async function buildApp({ config, db, redis, fetch: fetchImpl = fetch }: AppDeps) {
  const app = createServiceApp({
    name: 'identity', env: config.env, logLevel: config.logLevel, bodyLimit: 256 * 1024,
    // Xem IDENTITY_TRUST_PROXY trong config.ts. request.ip dùng cho giới hạn đăng nhập.
    fastify: { trustProxy: config.trustProxy === false ? false : (_address: string, hop: number) => hop < (config.trustProxy as number) },
  });
  await app.register(cookie);

  const tokens = await TokenIssuer.load(db, { privateKeyPem: config.jwtPrivateKey, ttlSeconds: config.accessTokenTtlSeconds });
  const identity = {
    config,
    db,
    sessions: new SessionStore(redis, config.sessionTtlSeconds),
    throttle: new LoginThrottle(redis),
  };
  registerAuthentication(app, identity);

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
  await app.register(async scope => passwordResetRoutes(scope, { ...identity, redis, fetch: fetchImpl }));
  await app.register(async scope => changeEmailRoutes(scope, { ...identity, redis, fetch: fetchImpl }));
  await app.register(async scope => jwksRoutes(scope, { tokens }));
  await app.register(async scope => internalRoutes(scope, {
    db, sessions: identity.sessions, tokens, internalApiKey: config.internalApiKey,
  }));
  return app;
}
