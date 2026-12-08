import type { FastifyInstance } from 'fastify';
import { commissionRateRequestSchema } from '@nextshop/contracts';
import type { Db } from '../../data/db.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import * as repo from './repository.ts';

export async function financeRoutes(app: FastifyInstance, { db }: { db: Db }) {
  // Công khai: người bán xem được mức phí sàn đang áp dụng.
  app.get('/finance/commission', async () => ({ rate: await repo.getCommissionRate(db) }));

  app.put('/admin/finance/commission', { preHandler: requireRole('ADMIN') }, async request => {
    const { rate } = commissionRateRequestSchema.parse(request.body);
    return { rate: await repo.setCommissionRate(db, requireUser(request), rate) };
  });
}
