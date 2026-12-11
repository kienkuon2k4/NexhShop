import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createReviewRequestSchema, replyReviewRequestSchema } from '@nextshop/contracts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });

export async function reviewRoutes(app: FastifyInstance, deps: repo.ReviewDeps) {
  const { db } = deps;
  app.get('/reviews/summary', async () => ({ summaries: await repo.listSummaries(db) }));

  app.get('/catalog/products/:id/reviews', async request => {
    const { id } = params.parse(request.params);
    return { reviews: await repo.listReviews(db, id) };
  });

  app.get('/me/reviews', async request => ({ productIds: await repo.listReviewedProducts(db, requireUser(request).id) }));

  app.post('/catalog/products/:id/reviews', async (request, reply) => {
    const { id } = params.parse(request.params);
    const input = createReviewRequestSchema.parse(request.body);
    const result = await repo.createReview(deps, requireUser(request), id, input);
    return reply.status('pending' in result ? 202 : 201).send(result);
  });

  const seller = { preHandler: requireRole('SELLER') };

  app.get('/seller/reviews', seller, async request => ({ reviews: await repo.listSellerReviews(db, requireUser(request).id) }));

  app.put('/seller/reviews/:id/reply', seller, async request => {
    const { id } = params.parse(request.params);
    const { content } = replyReviewRequestSchema.parse(request.body);
    return { review: await repo.replyToReview(deps, requireUser(request), id, content) };
  });

  app.delete('/seller/reviews/:id/reply', seller, async request => {
    const { id } = params.parse(request.params);
    return { review: await repo.removeReply(db, requireUser(request), id) };
  });
}
