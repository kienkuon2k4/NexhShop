import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createReviewRequestSchema } from '@nextshop/contracts';
import type { Db } from '../../data/db.ts';
import { requireUser } from '@nextshop/platform/auth';
import type { ContentChecker } from '../moderation/checker.ts';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });

export async function reviewRoutes(app: FastifyInstance, { db, check }: { db: Db; check: ContentChecker }) {
  app.get('/reviews/summary', async () => ({ summaries: await repo.listSummaries(db) }));

  app.get('/catalog/products/:id/reviews', async request => {
    const { id } = params.parse(request.params);
    return { reviews: await repo.listReviews(db, id) };
  });

  app.post('/catalog/products/:id/reviews', async (request, reply) => {
    const { id } = params.parse(request.params);
    const input = createReviewRequestSchema.parse(request.body);
    const result = await repo.createReview(db, check, requireUser(request), id, input);
    return reply.status('pending' in result ? 202 : 201).send(result);
  });
}
