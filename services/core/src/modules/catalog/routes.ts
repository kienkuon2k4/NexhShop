import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  adjustStockRequestSchema, lowStockThresholdRequestSchema, productInputSchema, productModerationContent,
} from '@nextshop/contracts';
import type { Db } from '../../db.ts';
import { requireRole, requireUser } from '../identity/routes.ts';
import type { ContentChecker } from '../moderation/checker.ts';
import * as moderation from '../moderation/repository.ts';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100).regex(/^[A-Za-z0-9._-]+$/, 'Mã sản phẩm không hợp lệ.') });

// Ảnh sản phẩm tải lên được gửi dạng data URL nên body lớn hơn các API khác.
const PRODUCT_BODY_LIMIT = 10 * 1024 * 1024;

export async function catalogRoutes(app: FastifyInstance, { db, check }: { db: Db; check: ContentChecker }) {
  app.get('/catalog/products', async () => ({ products: await repo.listProducts(db) }));

  const manage = { preHandler: requireRole('SELLER', 'ADMIN') };

  // Người bán đăng/sửa: kiểm duyệt tự động trước; nội dung bị gắn cờ chờ quản trị viên duyệt (202).
  // Quản trị viên sửa trực tiếp.
  app.put('/catalog/products/:id', { ...manage, bodyLimit: PRODUCT_BODY_LIMIT }, async (request, reply) => {
    const { id } = params.parse(request.params);
    const input = productInputSchema.parse(request.body);
    const actor = requireUser(request);
    if (actor.role === 'SELLER') {
      const action = await repo.assertCanSubmit(db, actor, id);
      if (await moderation.hasPending(db, 'product', id, actor.id)) throw moderation.alreadyPending();
      const result = await check(productModerationContent(input));
      if (result.flagged) {
        const entry = await moderation.enqueue(db, {
          kind: 'product', action, targetId: id, submittedBy: actor.id, payload: input, categories: result.categories,
        });
        return reply.status(202).send({ pending: true, entry });
      }
    }
    return { product: await repo.upsertProduct(db, actor, id, input) };
  });

  app.delete('/catalog/products/:id', manage, async (request, reply) => {
    const { id } = params.parse(request.params);
    await repo.deleteProduct(db, requireUser(request), id);
    return reply.status(204).send();
  });

  app.post('/catalog/products/:id/stock', manage, async request => {
    const { id } = params.parse(request.params);
    const { delta } = adjustStockRequestSchema.parse(request.body);
    return { product: await repo.adjustStock(db, requireUser(request), id, delta) };
  });

  app.put('/catalog/products/:id/low-stock-threshold', manage, async request => {
    const { id } = params.parse(request.params);
    const { threshold } = lowStockThresholdRequestSchema.parse(request.body);
    return { product: await repo.setLowStockThreshold(db, requireUser(request), id, threshold) };
  });
}
