import Fastify, { type FastifyRequest } from 'fastify';
import { decodeJwt } from 'jose';
import { z } from 'zod';
import { registerJwtAuthentication, remoteKeySet, requireUser, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { errorHandler } from '@nextshop/platform/http';
import type { Config } from './config.ts';
import type { NotificationHub } from './hub.ts';
import * as repo from './repository.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  hub: NotificationHub;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  /** Nhịp giữ kết nối SSE (phải ngắn hơn thời gian chờ của gateway và proxy). */
  heartbeatMs?: number;
  /** Giữ một kết nối SSE lâu nhất bao lâu (client tự nối lại). */
  maxStreamMs?: number;
};

const listQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const readBody = z.object({ ids: z.array(z.coerce.number().int().positive()).min(1).max(200).optional() }).default({});
const cursorSchema = z.coerce.number().int().nonnegative();

/** Thời điểm token người dùng hết hạn (token đã được xác minh ở onRequest; ở đây chỉ đọc exp). */
function tokenExpiry(request: FastifyRequest) {
  try {
    const exp = decodeJwt(request.headers.authorization!.slice(7)).exp;
    return exp ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Id thông báo cuối client đã nhận: Last-Event-ID (EventSource tự gửi khi nối lại) hoặc ?after=. */
function cursorOf(request: FastifyRequest) {
  const header = request.headers['last-event-id'];
  const query = (request.query as { after?: string }).after;
  const parsed = cursorSchema.safeParse(typeof header === 'string' && header ? header : query);
  return parsed.success ? parsed.data : null;
}

/**
 * Service notification: hộp thông báo của người dùng (REST) và luồng thông báo thời gian thực (Server-Sent Events).
 * SSE thay vì WebSocket: một chiều server → trình duyệt là đủ, đi qua gateway/Next như HTTP thường, EventSource tự
 * nối lại và gửi Last-Event-ID để nhận bù.
 */
export async function buildApp({ config, db, hub, keySet, heartbeatMs = 10_000, maxStreamMs = 10 * 60_000 }: AppDeps) {
  const app = Fastify({ logger: config.env === 'test' ? false : { level: config.logLevel }, bodyLimit: 16 * 1024 });
  app.setErrorHandler(errorHandler);
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));
  // Luồng SSE đang mở: đóng hết khi dừng service, không thì server chờ chúng mãi.
  const streams = new Set<() => void>();
  app.addHook('preClose', async () => {
    for (const close of [...streams]) close();
  });

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down', listen: hub.listening ? 'up' : 'down', streams: hub.connections,
    });
  });

  app.get('/notifications', async request => {
    const user = requireUser(request);
    return repo.listForUser(db, user.id, listQuery.parse(request.query));
  });

  app.post('/notifications/read', async request => {
    const user = requireUser(request);
    const { ids } = readBody.parse(request.body ?? {});
    return { unread: await repo.markRead(db, user.id, ids) };
  });

  app.get('/notifications/stream', async (request, reply) => {
    const user = requireUser(request);
    let cursor = cursorOf(request) ?? await repo.latestId(db, user.id);

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      // Nginx và các proxy tương tự: không gom response lại.
      'x-accel-buffering': 'no',
      'x-request-id': request.id,
    });
    let closed = false;
    const write = (chunk: string) => {
      if (!closed) raw.write(chunk);
    };
    // Mất kết nối thì EventSource chờ 3 giây rồi nối lại.
    write(`retry: 3000\n\n`);

    // Đọc và gửi các thông báo sau cursor; tín hiệu đến dồn dập thì chỉ chạy một lượt tại một thời điểm.
    let pumping = false;
    let again = false;
    const pump = async () => {
      if (pumping) {
        again = true;
        return;
      }
      pumping = true;
      try {
        do {
          again = false;
          const fresh = await repo.newerThan(db, user.id, cursor);
          for (const notification of fresh) {
            write(`id: ${notification.id}\nevent: notification\ndata: ${JSON.stringify(notification)}\n\n`);
            cursor = Number(notification.id);
          }
          if (fresh.length) {
            write(`event: unread\ndata: ${JSON.stringify({ unread: await repo.unreadCount(db, user.id) })}\n\n`);
            if (fresh.length === 50) again = true;
          }
        } while (again && !closed);
      } catch (error) {
        request.log.warn({ err: error }, 'Không đọc được thông báo mới, đóng luồng để client nối lại');
        close();
      } finally {
        pumping = false;
      }
    };

    const unsubscribe = hub.subscribe(user.id, () => void pump());
    const heartbeat = setInterval(() => write(`: ping\n\n`), heartbeatMs);
    // Đóng trước khi token hết hạn: client nối lại, gateway cấp token mới (phiên bị thu hồi thì lần nối lại bị 401).
    const expiry = tokenExpiry(request);
    const lifetime = Math.max(1000, Math.min(maxStreamMs, expiry ? expiry - Date.now() - 1000 : maxStreamMs));
    const deadline = setTimeout(() => close(), lifetime);

    function close() {
      if (closed) return;
      closed = true;
      streams.delete(close);
      unsubscribe();
      clearInterval(heartbeat);
      clearTimeout(deadline);
      raw.end();
    }
    streams.add(close);
    raw.on('close', close);
    // Gửi bù những gì lỡ trong lúc mất kết nối.
    void pump();
  });

  return app;
}
