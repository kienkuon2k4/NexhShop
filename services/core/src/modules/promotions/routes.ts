import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  boostInputSchema,
  flashSaleRequestInputSchema,
  rejectFlashSaleSchema,
  shopVoucherInputSchema,
  voucherStatusRequestSchema,
} from '@nextshop/contracts';
import type { Db } from '../../data/db.ts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import * as repo from './repository.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const codeParams = z.object({ code: z.string().min(1).max(40) });
const productParams = z.object({ productId: z.string().min(1).max(100) });

export async function promotionRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/vouchers', async () => ({ vouchers: await repo.listActiveVouchers(db) }));

  // ---- Người bán ----
  const seller = { preHandler: requireRole('SELLER') };

  app.get('/seller/vouchers', seller, async request => ({
    vouchers: await repo.listShopVouchers(db, requireUser(request).id),
  }));

  app.post('/seller/vouchers', seller, async (request, reply) => {
    const input = shopVoucherInputSchema.parse(request.body);
    return reply.status(201).send({ voucher: await repo.createShopVoucher(db, requireUser(request), input) });
  });

  app.post('/seller/vouchers/:code/status', seller, async request => {
    const { code } = codeParams.parse(request.params);
    const { status } = voucherStatusRequestSchema.parse(request.body);
    return { voucher: await repo.setShopVoucherStatus(db, requireUser(request), code, status) };
  });

  app.get('/seller/flash-sales', seller, async request => ({
    flashSales: await repo.listFlashSales(db, { sellerId: requireUser(request).id }),
  }));

  app.post('/seller/flash-sales', seller, async (request, reply) => {
    const input = flashSaleRequestInputSchema.parse(request.body);
    return reply.status(201).send({ flashSale: await repo.requestFlashSale(db, requireUser(request), input) });
  });

  app.get('/seller/boosts', seller, async request => ({ boosts: await repo.listBoosts(db, requireUser(request).id) }));

  app.put('/seller/boosts/:productId', seller, async request => {
    const { productId } = productParams.parse(request.params);
    const input = boostInputSchema.parse(request.body);
    return { boost: await repo.saveBoost(db, requireUser(request), productId, input) };
  });

  // ---- Quản trị ----
  const admin = { preHandler: requireRole('ADMIN') };

  app.get('/admin/flash-sales', admin, async () => ({ flashSales: await repo.listFlashSales(db) }));

  app.post('/admin/flash-sales/:id/approve', admin, async request => {
    const { id } = idParams.parse(request.params);
    return { flashSale: await repo.approveFlashSale(db, requireUser(request), id) };
  });

  app.post('/admin/flash-sales/:id/reject', admin, async request => {
    const { id } = idParams.parse(request.params);
    const { reason } = rejectFlashSaleSchema.parse(request.body ?? {});
    return { flashSale: await repo.rejectFlashSale(db, requireUser(request), id, reason) };
  });

  app.post('/admin/flash-sales/:id/end', admin, async request => {
    const { id } = idParams.parse(request.params);
    return { flashSale: await repo.endFlashSale(db, requireUser(request), id) };
  });

  app.get('/admin/boosts', admin, async () => ({ boosts: await repo.listBoosts(db) }));
}
