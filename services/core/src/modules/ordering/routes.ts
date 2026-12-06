import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  checkoutRequestSchema,
  createReturnRequestSchema,
  resolveReturnRequestSchema,
  updateOrderStatusRequestSchema,
} from '@nextshop/contracts';
import type { Db } from '../../db.ts';
import type { UserDirectory } from '../../users.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import { listActiveVouchers } from '../promotions/repository.ts';
import * as repo from './repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });
const cancelSchema = z.object({ note: z.string().trim().max(500).optional() }).default({});

export async function orderingRoutes(app: FastifyInstance, { db, users }: { db: Db; users: UserDirectory }) {
  app.get('/vouchers', async () => ({ vouchers: await listActiveVouchers(db) }));

  // ---- Người mua ----
  app.post('/orders/checkout', async (request, reply) => {
    const buyer = requireUser(request);
    const input = checkoutRequestSchema.parse(request.body);
    return reply.status(201).send({ orders: await repo.checkout(db, users, buyer, input) });
  });

  app.get('/me/orders', async request => ({ orders: await repo.listBuyerOrders(db, requireUser(request).id) }));

  app.post('/me/orders/:id/cancel', async request => {
    const { id } = params.parse(request.params);
    const { note } = cancelSchema.parse(request.body ?? {});
    return { order: await repo.changeStatus(db, requireUser(request), id, 'CANCELLED', { asBuyer: true, note }) };
  });

  app.post('/me/orders/:id/returns', async (request, reply) => {
    const { id } = params.parse(request.params);
    const input = createReturnRequestSchema.parse(request.body);
    return reply.status(201).send({ order: await repo.requestReturn(db, requireUser(request), id, input) });
  });

  // ---- Người bán (quản trị viên dùng được để hỗ trợ) ----
  const seller = { preHandler: requireRole('SELLER', 'ADMIN') };

  app.get('/seller/orders', { preHandler: requireRole('SELLER') }, async request => ({
    orders: await repo.listSellerOrders(db, requireUser(request).id),
  }));

  app.post('/seller/orders/:id/status', seller, async request => {
    const { id } = params.parse(request.params);
    const { status, note } = updateOrderStatusRequestSchema.parse(request.body);
    return { order: await repo.changeStatus(db, requireUser(request), id, status, { note }) };
  });

  app.post('/seller/returns/:id/resolve', seller, async request => {
    const { id } = params.parse(request.params);
    const { approve, sellerNote } = resolveReturnRequestSchema.parse(request.body);
    return { order: await repo.resolveReturn(db, requireUser(request), id, approve, sellerNote) };
  });

  // ---- Quản trị ----
  app.get('/admin/orders', { preHandler: requireRole('ADMIN') }, async () => ({ orders: await repo.listAllOrders(db) }));
}
