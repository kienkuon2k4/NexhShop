import Fastify from 'fastify';
import { registerJwtAuthentication, remoteKeySet, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { errorHandler } from '@nextshop/platform/http';
import { createInternalClient } from '@nextshop/platform/internal';
import { httpAddressBook, type AddressBook } from './addresses.ts';
import type { Config } from './config.ts';
import type { FlashGate } from './flash-gate.ts';
import { orderingRoutes } from './routes.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  /** Sổ địa chỉ; mặc định gọi API nội bộ của identity. */
  addresses?: AddressBook;
  /** Cổng suất flash sale; null: không chặn trước (kho vẫn kiểm suất). */
  gate?: FlashGate | null;
};

/**
 * Service ordering: đặt hàng (saga với kho của core), xử lý đơn, thanh toán, trả hàng.
 * Người dùng đến từ token nội bộ do gateway gắn (xem packages/platform/src/auth.ts).
 */
export async function buildApp({ config, db, keySet, addresses, gate = null }: AppDeps) {
  const app = Fastify({
    logger: config.env === 'test' ? false : { level: config.logLevel },
    bodyLimit: 256 * 1024,
  });
  app.setErrorHandler(errorHandler);
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down' });
  });

  await app.register(async scope => orderingRoutes(scope, {
    db,
    gate,
    addresses: addresses ?? httpAddressBook(createInternalClient({
      name: 'tài khoản', baseUrl: config.identityUrl, key: config.internalApiKey,
    })),
  }));
  return app;
}
