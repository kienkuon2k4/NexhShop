import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supportMessageRequestSchema } from '@nextshop/contracts';
import type { Db } from '../../db.ts';
import type { UserDirectory } from '../../users.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import * as repo from './repository.ts';

const params = z.object({ userId: z.string().min(1).max(100) });

export async function supportRoutes(app: FastifyInstance, { db, users }: { db: Db; users: UserDirectory }) {
  // ---- Người dùng: chỉ thấy hội thoại của chính mình ----
  app.get('/support/conversation', async request => ({
    conversation: await repo.findConversation(db, users, requireUser(request).id),
  }));

  app.post('/support/messages', async request => {
    const { text } = supportMessageRequestSchema.parse(request.body);
    return { conversation: await repo.sendUserMessage(db, users, requireUser(request), text) };
  });

  app.post('/support/agent', async request => ({ conversation: await repo.requestAgent(db, users, requireUser(request)) }));

  app.post('/support/bot', async request => ({ conversation: await repo.switchToBot(db, users, requireUser(request)) }));

  // ---- Quản trị viên ----
  const admin = { preHandler: requireRole('ADMIN') };

  app.get('/admin/support/conversations', admin, async () => ({ conversations: await repo.listConversations(db, users) }));

  app.post('/admin/support/conversations/:userId/messages', admin, async request => {
    const { userId } = params.parse(request.params);
    const { text } = supportMessageRequestSchema.parse(request.body);
    return { conversation: await repo.sendAgentMessage(db, users, requireUser(request), userId, text) };
  });

  app.post('/admin/support/conversations/:userId/read', admin, async (request, reply) => {
    const { userId } = params.parse(request.params);
    await repo.markReadByAdmin(db, userId);
    return reply.status(204).send();
  });
}
