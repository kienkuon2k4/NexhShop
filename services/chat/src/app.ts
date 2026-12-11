import { z } from 'zod';
import { shopChatMessageSchema, shopChatReadSchema, supportMessageRequestSchema } from '@nextshop/contracts';
import { registerJwtAuthentication, remoteKeySet, requireRole, requireUser, type KeySet } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { ALL, type PgListener } from '@nextshop/platform/pg-listener';
import { eventStreams } from '@nextshop/platform/sse';
import { createServiceApp } from '@nextshop/platform/service';
import type { Config } from './config.ts';
import type { Directory } from './clients/directory.ts';
import * as repo from './data/repository.ts';
import * as shopChat from './data/shop-chat.ts';

export type AppDeps = {
  config: Config;
  db: Db;
  directory: Directory;
  listener: PgListener;
  /** Tín hiệu của chat người mua - shop (khóa: id người dùng). */
  shopChatListener: PgListener;
  /** Khóa xác minh token người dùng; mặc định lấy JWKS từ identity. */
  keySet?: KeySet;
  heartbeatMs?: number;
};

const params = z.object({ userId: z.string().min(1).max(100) });
const sellerParams = z.object({ sellerId: z.string().min(1).max(100) });
const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const chatParams = z.object({ chatId: id });
const messagesQuery = z.object({ before: id.optional() });

/**
 * Service chat: hội thoại hỗ trợ giữa người dùng và ban quản trị sàn, và chat giữa người mua với shop. Gửi tin bằng
 * POST, nhận tin thời gian thực qua một luồng Server-Sent Events chung (`GET /support/stream`):
 * - `changed` kèm id hội thoại hỗ trợ vừa đổi: người dùng chỉ nhận của mình, quản trị viên nhận của mọi hội thoại;
 * - `chats`: chat người mua - shop của chính người đang đăng nhập vừa đổi.
 */
export async function buildApp({ config, db, directory, listener, shopChatListener, keySet, heartbeatMs }: AppDeps) {
  const app = createServiceApp({ name: 'chat', env: config.env, logLevel: config.logLevel, bodyLimit: 16 * 1024 });
  registerJwtAuthentication(app, keySet ?? remoteKeySet(`${config.identityUrl}/.well-known/jwks.json`));
  const openStream = eventStreams(app, { heartbeatMs });

  app.get('/health', async (_request, reply) => {
    const ok = await db.query('SELECT 1').then(() => true, () => false);
    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded', postgres: ok ? 'up' : 'down', listen: listener.listening && shopChatListener.listening ? 'up' : 'down', streams: listener.connections,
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

  app.get('/support/stream', async (request, reply) => {
    const user = requireUser(request);
    const stream = openStream(request, reply);
    // Tín hiệu dồn dập (vd. quản trị viên trả lời liên tục) gộp lại trong 100ms.
    const pending = new Set<string>();
    let chatsChanged = false;
    let timer: NodeJS.Timeout | null = null;
    const flush = () => {
      timer = null;
      for (const conversationId of pending) stream.send('changed', { conversationId });
      pending.clear();
      if (chatsChanged) stream.send('chats', {});
      chatsChanged = false;
    };
    const key = user.role === 'ADMIN' ? ALL : user.id;
    // Khóa ALL: vừa nối lại LISTEN, có thể đã lỡ tín hiệu: báo client tải lại toàn bộ ('*').
    const unsubscribe = listener.subscribe(key, changed => {
      pending.add(changed === ALL ? '*' : changed);
      timer ??= setTimeout(flush, 100);
    });
    const unsubscribeChats = shopChatListener.subscribe(user.id, () => {
      chatsChanged = true;
      timer ??= setTimeout(flush, 100);
    });
    stream.onClose(() => {
      unsubscribe();
      unsubscribeChats();
      if (timer) clearTimeout(timer);
    });
    stream.send('ready', { scope: key === ALL ? 'all' : 'own' });
  });

  // ---- Chat người mua - shop: mỗi người chỉ thấy cuộc trò chuyện mình tham gia ----
  app.get('/chats', async request => ({ chats: await shopChat.listChats(db, directory, requireUser(request).id) }));

  // Người mua nhắn cho shop (tin đầu tiên mở cuộc trò chuyện). Shop chỉ trả lời, không tự mở để tránh tin rác.
  app.post('/chats/shops/:sellerId/messages', async request => {
    const { sellerId } = sellerParams.parse(request.params);
    const input = shopChatMessageSchema.parse(request.body);
    return { chat: await shopChat.sendToShop(db, directory, requireUser(request), sellerId, input) };
  });

  app.get('/chats/:chatId/messages', async request => {
    const { chatId } = chatParams.parse(request.params);
    const { before } = messagesQuery.parse(request.query);
    return shopChat.listMessages(db, chatId, requireUser(request).id, before);
  });

  app.post('/chats/:chatId/messages', async request => {
    const { chatId } = chatParams.parse(request.params);
    const input = shopChatMessageSchema.parse(request.body);
    return { chat: await shopChat.sendMessage(db, directory, requireUser(request).id, chatId, input) };
  });

  app.post('/chats/:chatId/read', async (request, reply) => {
    const { chatId } = chatParams.parse(request.params);
    const { messageId } = shopChatReadSchema.parse(request.body);
    await shopChat.markRead(db, requireUser(request).id, chatId, messageId);
    return reply.status(204).send();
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
