import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { moderationDecisionSchema, moderationRejectSchema, type ModerationEntryDto, type ModerationKind } from '@nextshop/contracts';
import type { Db } from '../../db.ts';
import { requireRole, requireUser } from '../identity/routes.ts';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });

/** Áp dụng nội dung đã duyệt (module sở hữu nội dung cung cấp: catalog cho sản phẩm, reviews cho đánh giá). */
export type ApplyApproved = Record<ModerationKind, (entry: ModerationEntryDto) => Promise<unknown>>;

export async function moderationRoutes(app: FastifyInstance, { db, apply }: { db: Db; apply: ApplyApproved }) {
  const admin = { preHandler: requireRole('ADMIN') };

  app.get('/admin/moderation', admin, async () => ({ entries: await repo.listEntries(db) }));

  app.post('/admin/moderation/:id/approve', admin, async request => {
    const { id } = params.parse(request.params);
    const { reason } = moderationDecisionSchema.parse(request.body ?? {});
    const entry = await repo.claim(db, requireUser(request), id, 'APPROVED', reason);
    try {
      await apply[entry.kind](entry);
    } catch (error) {
      await repo.unclaim(db, id);
      throw error;
    }
    return { entry: (await repo.listEntries(db, { id }))[0] };
  });

  app.post('/admin/moderation/:id/reject', admin, async request => {
    const { id } = params.parse(request.params);
    const { reason } = moderationRejectSchema.parse(request.body);
    await repo.claim(db, requireUser(request), id, 'REJECTED', reason);
    return { entry: (await repo.listEntries(db, { id }))[0] };
  });

  // Người bán xem sản phẩm của mình đang chờ duyệt / bị từ chối.
  app.get('/seller/moderation', { preHandler: requireRole('SELLER') }, async request => ({
    entries: await repo.listEntries(db, { submittedBy: requireUser(request).id, kind: 'product' }),
  }));
}
