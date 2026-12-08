import { z } from 'zod';
import { supportMessageRequestSchema } from '@nextshop/contracts';
import { registerJwtAuthentication, remoteKeySet, requireRole, requireUser, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { ALL, type PgListener } from '@nextshop/platform/pg-listener';
import { eventStreams } from '@nextshop/platform/sse';
import { createServiceApp } from '@nextshop/platform/service';
import type { Config } from './config.ts';
import type { Directory } from './clients/directory.ts';
import * as repo from './data/repository.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  directory: Directory;
  listener: PgListener;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  heartbeatMs?: number;
};

const params = z.object({ userId: z.string().min(1).max(100) });

/**
 * Service chat: hội thoại hỗ trợ giữa người dùng và ban quản trị sàn. Gửi tin bằng POST, nhận tin thời gian thực qua
 * Server-Sent Events (`GET /support/stream`): mỗi khi một hội thoại đổi, luồng phát `changed` kèm id hội thoại để web
 * tải lại. Người dùng chỉ nhận tín hiệu hội thoại của mình, quản trị viên nhận của mọi hội thoại.
 */
export async function buildApp({ config, db, directory, listener, keySet, heartbeatMs }: AppDeps) {
  const app = createServiceApp({ name: 'chat', env: config.env, logLevel: config.logLevel, bodyLimit: 16 * 1024 });
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));
  const openStream = eventStreams(app, { heartbeatMs });

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down', listen: listener.listening ? 'up' : 'down', streams: listener.connections,
    });
  });

  // ---- Người dùng: chỉ thấy hội thoại của chính mình ----
  app.get('/support/conversation', async request => ({
    conversation: await repo.findConversation(db, directory, requireUser(request).id),
  }));

  app.post('/support/messages', async request => {
    const { text } = supportMessageRequestSchema.parse(request.body);
    return { conversation: await repo.sendUserMessage(db, directory, requireUser(request), text) };
  });

  app.post('/support/agent', async request => ({ conversation: await repo.requestAgent(db, directory, requireUser(request)) }));

  app.post('/support/bot', async request => ({ conversation: await repo.switchToBot(db, directory, requireUser(request)) }));

  app.get('/support/stream', async (request, reply) => {
    const user = requireUser(request);
    const stream = openStream(request, reply);
    // Tín hiệu dồn dập (vd. quản trị viên trả lời liên tục) gộp lại trong 100ms.
    const pending = new Set<string>();
    let timer: NodeJS.Timeout | null = null;
    const flush = () => {
      timer = null;
      for (const conversationId of pending) stream.send('changed', { conversationId });
      pending.clear();
    };
    const key = user.role === 'ADMIN' ? ALL : user.id;
    // Khóa ALL: vừa nối lại LISTEN, có thể đã lỡ tín hiệu: báo client tải lại toàn bộ ('*').
    const unsubscribe = listener.subscribe(key, changed => {
      pending.add(changed === ALL ? '*' : changed);
      timer ??= setTimeout(flush, 100);
    });
    stream.onClose(() => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    });
    stream.send('ready', { scope: key === ALL ? 'all' : 'own' });
  });

  // ---- Quản trị viên ----
  const admin = { preHandler: requireRole('ADMIN') };

  app.get('/admin/support/conversations', admin, async () => ({ conversations: await repo.listConversations(db, directory) }));

  app.post('/admin/support/conversations/:userId/messages', admin, async request => {
    const { userId } = params.parse(request.params);
    const { text } = supportMessageRequestSchema.parse(request.body);
    return { conversation: await repo.sendAgentMessage(db, directory, requireUser(request), userId, text) };
  });

  app.post('/admin/support/conversations/:userId/read', admin, async (request, reply) => {
    const { userId } = params.parse(request.params);
    await repo.markReadByAdmin(db, userId);
    return reply.status(204).send();
  });

  return app;
}
