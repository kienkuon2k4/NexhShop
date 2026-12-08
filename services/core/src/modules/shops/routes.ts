import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { rejectShopApplicationSchema, shopApplicationInputSchema } from '@nextshop/contracts';
import type { Db } from '../../data/db.ts';
import type { UserDirectory } from '../../clients/users.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });

export async function shopRoutes(app: FastifyInstance, { db, users }: { db: Db; users: UserDirectory }) {
  // ---- Người dùng ----
  app.get('/me/shop', async request => ({ shop: await repo.findShop(db, requireUser(request).id) }));

  app.get('/me/shop-applications', async request => ({
    applications: await repo.listApplications(db, users, { userId: requireUser(request).id }),
  }));

  app.post('/shop-applications', async (request, reply) => {
    const user = requireUser(request);
    const input = shopApplicationInputSchema.parse(request.body);
    return reply.status(201).send({ application: await repo.submitApplication(db, users, user, input) });
  });

  // ---- Quản trị ----
  const admin = { preHandler: requireRole('ADMIN') };

  app.get('/admin/shop-applications', admin, async () => ({ applications: await repo.listApplications(db, users) }));

  app.get('/admin/shops', admin, async () => ({ shops: await repo.listShops(db, users) }));

  app.post('/admin/shop-applications/:id/approve', admin, async request => {
    const { id } = params.parse(request.params);
    return { application: await repo.approveApplication(db, users, requireUser(request), id) };
  });

  app.post('/admin/shop-applications/:id/reject', admin, async request => {
    const { id } = params.parse(request.params);
    const { reason } = rejectShopApplicationSchema.parse(request.body ?? {});
    return { application: await repo.rejectApplication(db, users, requireUser(request), id, reason) };
  });
}
