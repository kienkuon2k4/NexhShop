import cookie from '@fastify/cookie';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { errorHandler } from './http/errors.ts';
import { identityRoutes, registerAuthentication } from './modules/identity/routes.ts';
import { LoginThrottle, SessionStore } from './modules/identity/sessions.ts';
import type { RedisClient } from './redis.ts';

export type AppDeps = { config: Config; db: Db; redis: RedisClient };

export async function buildApp({ config, db, redis }: AppDeps) {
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
  return app;
}
