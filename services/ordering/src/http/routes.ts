import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CARRIERS,
  carrierSchema,
  checkoutRequestSchema,
  createReturnRequestSchema,
  resolveReturnRequestSchema,
  shipmentInputSchema,
  shipmentProgressSchema,
  updateOrderStatusRequestSchema,
} from '@nextshop/contracts';
import { requireRole, requireUser } from '@nextshop/platform/auth';
import type { Db } from '@nextshop/platform/db';
import { AppError } from '@nextshop/platform/http';
import type { AddressBook } from '../clients/addresses.ts';
import type { FlashGate } from '../domain/flash-gate.ts';
import * as repo from '../data/repository.ts';

const params = z.object({ id: z.string().min(1).max(100) });
const checkoutParams = z.object({ id: z.uuid() });
const cancelSchema = z.object({ note: z.string().trim().max(500).optional() }).default({});

export async function orderingRoutes(app: FastifyInstance, { db, addresses, gate, sandbox }: {
  db: Db; addresses: AddressBook; gate: FlashGate | null; sandbox: repo.ShippingSandbox | null;
}) {
  // ---- Người mua ----
  // Nhận yêu cầu ngay (202); kho giữ hàng bất đồng bộ. Client hỏi lại GET /me/checkouts/:id để biết kết quả.
  app.post('/orders/checkout', async (request, reply) => {
    const buyer = requireUser(request);
    const input = checkoutRequestSchema.parse(request.body);
    // Địa chỉ thuộc service identity; chụp lại vào đơn để đơn không đổi khi người mua sửa sổ địa chỉ.
    const address = await addresses.findAddress(buyer.id, input.addressId);
    if (!address) throw new AppError(400, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ nhận hàng. Vui lòng chọn lại.');
    const checkout = await repo.requestCheckout(db, buyer, address, input, gate);
    // Nối mã request với saga: các sự kiện của lần đặt hàng mang correlationId = checkoutId.
    request.log.info({ checkoutId: checkout.id, status: checkout.status }, 'Nhận đặt hàng');
    return reply.status(checkout.status === 'PROCESSING' ? 202 : 200).send({ checkout });
  });

  app.get('/me/checkouts/:id', async request => {
    const { id } = checkoutParams.parse(request.params);
    return { checkout: await repo.getCheckout(db, requireUser(request).id, id) };
  });

  // Cổng thanh toán giả lập (demo): thanh toán thành công cho cả lần đặt hàng.
  app.post('/me/checkouts/:id/pay', async request => {
    const { id } = checkoutParams.parse(request.params);
    return { checkout: await repo.payCheckout(db, requireUser(request), id) };
  });

  app.get('/me/orders', async request => ({ orders: await repo.listBuyerOrders(db, requireUser(request).id) }));

  app.post('/me/orders/:id/cancel', async request => {
    const { id } = params.parse(request.params);
    const { note } = cancelSchema.parse(request.body ?? {});
    return { order: await repo.changeStatus(db, requireUser(request), id, 'CANCELLED', { asBuyer: true, note }) };
  });

  app.post('/me/orders/:id/received', async request => {
    const { id } = params.parse(request.params);
    return { order: await repo.changeStatus(db, requireUser(request), id, 'DELIVERED', { asBuyer: true }) };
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
    const { status, note, shipment } = updateOrderStatusRequestSchema.parse(request.body);
    return { order: await repo.changeStatus(db, requireUser(request), id, status, { note, shipment, sandbox }) };
  });

  // Các đơn vị vận chuyển shop chọn được (NextShip giả lập chỉ khi bật SHIPPING_SANDBOX).
  app.get('/seller/orders/carriers', seller, async () => ({
    carriers: carrierSchema.options.filter(id => sandbox || CARRIERS[id].tracking !== 'AUTO'),
  }));

  app.put('/seller/orders/:id/shipment', seller, async request => {
    const { id } = params.parse(request.params);
    return { order: await repo.updateShipment(db, requireUser(request), id, shipmentInputSchema.parse(request.body), sandbox) };
  });

  app.post('/seller/orders/:id/shipment/progress', seller, async request => {
    const { id } = params.parse(request.params);
    return { order: await repo.progressShipment(db, requireUser(request), id, shipmentProgressSchema.parse(request.body)) };
  });

  app.post('/seller/returns/:id/resolve', seller, async request => {
    const { id } = params.parse(request.params);
    const { approve, sellerNote } = resolveReturnRequestSchema.parse(request.body);
    return { order: await repo.resolveReturn(db, requireUser(request), id, approve, sellerNote) };
  });

  // ---- Quản trị ----
  app.get('/admin/orders', { preHandler: requireRole('ADMIN') }, async () => ({ orders: await repo.listAllOrders(db) }));
}
