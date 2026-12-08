import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { registerJwtAuthentication, remoteKeySet, requireUser, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import type { PgListener } from '@nextshop/platform/pg-listener';
import { eventStreams } from '@nextshop/platform/sse';
import { createServiceApp } from '@nextshop/platform/service';
import type { Config } from './config.ts';
import * as repo from './data/repository.ts';
import type { EmailSender } from './domain/email.ts';
import { newsletterRoutes } from './http/newsletter.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  /** Tín hiệu "người dùng X có thông báo mới" (LISTEN kênh repo.CHANNEL). */
  listener: PgListener;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  /** Nhịp giữ kết nối SSE (phải ngắn hơn thời gian chờ của gateway và proxy). */
  heartbeatMs?: number;
  /** Gửi email xác nhận nhận tin ngay trong request (null: chưa cấu hình nhà cung cấp email). */
  newsletterSender?: EmailSender | null;
};

const listQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const readBody = z.object({ ids: z.array(z.coerce.number().int().positive()).min(1).max(200).optional() }).default({});
const cursorSchema = z.coerce.number().int().nonnegative();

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
export async function buildApp({ config, db, listener, keySet, heartbeatMs, newsletterSender = null }: AppDeps) {
  const app = createServiceApp({ name: 'notification', env: config.env, logLevel: config.logLevel, bodyLimit: 16 * 1024 });
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));
  const openStream = eventStreams(app, { heartbeatMs });

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down', listen: listener.listening ? 'up' : 'down', streams: listener.connections,
    });
  });

  await newsletterRoutes(app, { config, db, sender: newsletterSender });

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
    const stream = openStream(request, reply);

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
            stream.send('notification', notification, notification.id);
            cursor = Number(notification.id);
          }
          if (fresh.length) {
            stream.send('unread', { unread: await repo.unreadCount(db, user.id) });
            if (fresh.length === 50) again = true;
          }
        } while (again && !stream.closed);
      } catch (error) {
        request.log.warn({ err: error }, 'Không đọc được thông báo mới, đóng luồng để client nối lại');
        stream.close();
      } finally {
        pumping = false;
      }
    };

    stream.onClose(listener.subscribe(user.id, () => void pump()));
    // Gửi bù những gì lỡ trong lúc mất kết nối.
    void pump();
  });

  return app;
}
