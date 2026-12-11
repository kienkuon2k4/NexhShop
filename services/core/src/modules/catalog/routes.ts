import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  adjustStockRequestSchema, catalogQuerySchema, lowStockThresholdRequestSchema, productInputSchema, productModerationContent,
} from '@nextshop/contracts';
import type { Db } from '../../data/db.ts';
import { notFound } from '../../http/errors.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import { keywordCheck } from '../moderation/checker.ts';
import * as moderation from '../moderation/repository.ts';
import * as repo from './repository.ts';
import { listVersions } from './review.ts';

const params = z.object({ id: z.string().min(1).max(100).regex(/^[A-Za-z0-9._-]+$/, 'Mã sản phẩm không hợp lệ.') });

// Ảnh nằm ở service media (sản phẩm chỉ chứa URL), nhưng mô tả/thông số có thể dài.
const PRODUCT_BODY_LIMIT = 1024 * 1024;

/** `aiReview`: có kiểm duyệt AI chạy nền (khóa OpenAI) cho nội dung người bán đăng. */
export async function catalogRoutes(app: FastifyInstance, { db, aiReview }: { db: Db; aiReview: boolean }) {
  app.get('/catalog/products', async request => repo.findProducts(db, catalogQuerySchema.parse(request.query)));

  app.get('/catalog/home', async () => repo.homeSections(db));

  // Trang sản phẩm; HEAD để web biết sản phẩm còn bán không trước khi trả trang (mã 404 thật).
  app.get('/catalog/products/by-slug/:slug', async request => {
    const { slug } = z.object({ slug: z.string().min(1).max(300) }).parse(request.params);
    const product = await repo.findProductBySlug(db, slug);
    if (!product) throw notFound('sản phẩm');
    return { product };
  });

  const manage = { preHandler: requireRole('SELLER', 'ADMIN') };

  // Người bán đăng/sửa: bộ lọc từ khóa chạy ngay, nội dung bị gắn cờ chờ quản trị viên duyệt (202). Nội dung qua được
  // thì đăng luôn và (nếu bật AI) được kiểm duyệt AI chạy nền, kể cả ảnh; AI gắn cờ thì sản phẩm quay về phiên bản trước.
  // Quản trị viên sửa trực tiếp.
  app.put('/catalog/products/:id', { ...manage, bodyLimit: PRODUCT_BODY_LIMIT }, async (request, reply) => {
    const { id } = params.parse(request.params);
    const input = productInputSchema.parse(request.body);
    const actor = requireUser(request);
    if (actor.role === 'SELLER') {
      const action = await repo.assertCanSubmit(db, actor, id);
      if (await moderation.hasPending(db, 'product', id, actor.id)) throw moderation.alreadyPending();
      const result = keywordCheck(productModerationContent(input).text);
      if (result.flagged) {
        const entry = await moderation.enqueue(db, actor, {
          kind: 'product', action, targetId: id, payload: input, categories: result.categories,
        });
        return reply.status(202).send({ pending: true, entry });
      }
    }
    return { product: await repo.upsertProduct(db, actor, id, input, { review: actor.role === 'SELLER' && aiReview }) };
  });

  // Lịch sử phiên bản và kết quả kiểm duyệt AI (người bán xem sản phẩm của mình, quản trị viên xem mọi sản phẩm).
  app.get('/catalog/products/:id/versions', manage, async request => {
    const { id } = params.parse(request.params);
    const actor = requireUser(request);
    const product = await repo.findProduct(db, id);
    if (!product || (actor.role !== 'ADMIN' && product.seller_id !== actor.id)) throw notFound('sản phẩm');
    return { versions: await listVersions(db, id, product.version), hidden: !!product.hidden_at };
  });

  app.delete('/catalog/products/:id', manage, async (request, reply) => {
    const { id } = params.parse(request.params);
    await repo.deleteProduct(db, requireUser(request), id);
    return reply.status(204).send();
  });

  app.post('/catalog/products/:id/stock', manage, async request => {
    const { id } = params.parse(request.params);
    const { delta, variant } = adjustStockRequestSchema.parse(request.body);
    return { product: await repo.adjustStock(db, requireUser(request), id, delta, variant) };
  });

  app.put('/catalog/products/:id/low-stock-threshold', manage, async request => {
    const { id } = params.parse(request.params);
    const { threshold } = lowStockThresholdRequestSchema.parse(request.body);
    return { product: await repo.setLowStockThreshold(db, requireUser(request), id, threshold) };
  });
}
