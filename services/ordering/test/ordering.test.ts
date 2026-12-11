import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  CHECKOUT_REQUESTED,
  ORDER_CANCELLED,
  ORDER_DELIVERED,
  ORDER_REFUNDED,
  ORDER_REFUND_REQUIRED,
  ORDER_RETURN_APPROVED, ORDER_STATUS_CHANGED,
  ORDER_SHIPPED,
  PAYMENT_REFUND_REQUIRED,
  PAYMENT_REQUESTED,
  PAYMENT_SUCCEEDED,
  type CheckoutDto,
  type CheckoutRequestedPayload,
  type OrderDto,
  type OrderStatusChangedPayload,
} from '@nextshop/contracts';
import { advanceSandboxShipments, expireUnpaidOrders } from '../src/data/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });

let admin: Session, shopA: Session, shopB: Session, buyer: Session, otherBuyer: Session;
let addressId: string;

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const request = (items: object[], extra: object = {}) => ({
  checkoutId: randomUUID(), items, addressId, paymentMethod: 'COD', ...extra,
});

/** Người mua đặt hàng rồi kho giả trả lời; trả về lần đặt hàng sau khi saga xong. */
async function placeOrder(items: object[] = [{ productId: 'p-a', quantity: 2 }], extra: object = {},
  reject?: { code: string; message: string }): Promise<CheckoutDto> {
  const res = await call(buyer, 'POST', '/orders/checkout', request(items, extra));
  assert.equal(res.statusCode, 202, res.body);
  const [requested] = await ctx.takeEvents();
  assert.equal(requested.type, CHECKOUT_REQUESTED);
  await ctx.stockReply(requested.payload as CheckoutRequestedPayload, reject);
  return (await call(buyer, 'GET', `/me/checkouts/${res.json().checkout.id}`)).json().checkout;
}

const SHIPMENT = { carrier: 'GHN', trackingCode: 'GHN123456' };
const setStatus = (who: Session, id: string, status: string, shipment: object | undefined = SHIPMENT) =>
  call(who, 'POST', `/seller/orders/${id}/status`, { status, ...(status === 'SHIPPED' ? { shipment } : {}) });

beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn('admin', 'ADMIN');
  shopA = await ctx.signIn('shop-a', 'SELLER');
  shopB = await ctx.signIn('shop-b', 'SELLER');
  buyer = await ctx.signIn('buyer');
  otherBuyer = await ctx.signIn('buyer-2');
  addressId = ctx.addresses.add('buyer').id;
});

describe('đặt hàng (saga)', () => {
  test('nhận yêu cầu ngay và phát checkout.requested; gửi lại cùng mã không phát lại', async () => {
    const body = request([{ productId: 'p-a', quantity: 2, variant: 'Đen' }], { voucherCode: 'giam40k', expectedTotal: 230_000 });
    const first = await call(buyer, 'POST', '/orders/checkout', body);
    assert.equal(first.statusCode, 202);
    assert.deepEqual(first.json().checkout, {
      id: body.checkoutId, status: 'PROCESSING', paymentMethod: 'COD', error: null, orders: [],
      createdAt: first.json().checkout.createdAt,
    });
    const events = await ctx.takeEvents();
    assert.equal(events.length, 1);
    assert.deepEqual({ ...events[0].payload, requestedAt: undefined }, {
      checkoutId: body.checkoutId, buyerId: 'buyer', items: [{ productId: 'p-a', quantity: 2, variant: 'Đen' }],
      voucherCode: 'GIAM40K', expectedTotal: 230_000, requestedAt: undefined,
    });

    assert.equal((await call(buyer, 'POST', '/orders/checkout', body)).statusCode, 202);
    assert.equal((await ctx.takeEvents()).length, 0);
    // Người khác không dùng lại được mã đặt hàng (địa chỉ cũng không thuộc họ).
    ctx.addresses.add('buyer-2');
    const stolen = await call(otherBuyer, 'POST', '/orders/checkout', { ...body, addressId: ctx.addresses.addresses.get('buyer-2')![0].id });
    assert.equal(stolen.json().error.code, 'CHECKOUT_CONFLICT');
    assert.equal((await call(otherBuyer, 'GET', `/me/checkouts/${body.checkoutId}`)).statusCode, 404);
  });

  test('kho giữ hàng xong: mỗi shop một đơn, giá lấy từ kho', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 2 }, { productId: 'p-b', quantity: 1 }]);
    assert.equal(checkout.status, 'COMPLETED');
    assert.equal(checkout.orders.length, 2);
    const a = checkout.orders.find(order => order.sellerId === 'shop-a')!;
    assert.equal(a.status, 'PENDING');
    assert.equal(a.subtotal, 200_000);
    assert.equal(a.total, 230_000);
    assert.equal(a.shopName, 'Shop A');
    assert.equal(a.commissionFee, 16_000);
    assert.equal(a.shippingAddress.receiverName, 'Người nhận buyer');
    assert.equal(a.paymentDueAt, null);
    assert.deepEqual(a.events.map(event => [event.type, event.status]), [['CREATED', 'PENDING']]);
    assert.match(a.orderNumber, /^NX-\d{4}-\d{6}$/);
  });

  test('sự kiện kho đến trùng không tạo đơn trùng', async () => {
    const res = await call(buyer, 'POST', '/orders/checkout', request([{ productId: 'p-a', quantity: 1 }]));
    const [requested] = await ctx.takeEvents();
    await ctx.stockReply(requested.payload as CheckoutRequestedPayload);
    await ctx.stockReply(requested.payload as CheckoutRequestedPayload);
    await ctx.stockReply(requested.payload as CheckoutRequestedPayload, { code: 'OUT_OF_STOCK', message: 'Hết hàng.' });
    const { checkout } = (await call(buyer, 'GET', `/me/checkouts/${res.json().checkout.id}`)).json();
    assert.equal(checkout.status, 'COMPLETED');
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders.length, 1);
  });

  test('kho từ chối: không có đơn, người mua thấy lý do', async () => {
    const checkout = await placeOrder(undefined, {}, { code: 'OUT_OF_STOCK', message: '"Nồi chiên" chỉ còn 1 sản phẩm.' });
    assert.equal(checkout.status, 'REJECTED');
    assert.deepEqual(checkout.error, { code: 'OUT_OF_STOCK', message: '"Nồi chiên" chỉ còn 1 sản phẩm.' });
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders.length, 0);
  });

  test('từ chối địa chỉ của người khác, khách chưa đăng nhập; identity tắt thì báo 503', async () => {
    const other = ctx.addresses.add('buyer-2');
    assert.equal((await call(buyer, 'POST', '/orders/checkout', request([{ productId: 'p-a', quantity: 1 }], { addressId: other.id })))
      .json().error.code, 'ADDRESS_NOT_FOUND');
    assert.equal((await call(null, 'POST', '/orders/checkout', {})).statusCode, 401);
    ctx.addresses.down = true;
    assert.equal((await call(buyer, 'POST', '/orders/checkout', request([{ productId: 'p-a', quantity: 1 }]))).statusCode, 503);
    assert.equal((await ctx.takeEvents()).length, 0);
  });
});

describe('thanh toán trước', () => {
  test('đơn VietQR chờ thanh toán, shop chưa thấy; ngân hàng báo có thì chờ shop xác nhận', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }, { productId: 'p-b', quantity: 1 }], { paymentMethod: 'VIETQR' });
    assert.ok(checkout.orders.every(order => order.status === 'AWAITING_PAYMENT' && order.paymentDueAt));
    const [order] = checkout.orders.filter(o => o.sellerId === 'shop-a');
    assert.equal((await call(shopA, 'GET', '/seller/orders')).json().orders.length, 0);
    assert.equal((await setStatus(shopA, order.id, 'PACKING')).statusCode, 409);

    // Service payment được yêu cầu thu tổng tiền của cả lần đặt hàng.
    const [requested] = await ctx.takeEvents();
    assert.equal(requested.type, PAYMENT_REQUESTED);
    assert.equal(requested.payload.amount, checkout.orders.reduce((sum, o) => sum + o.total, 0));
    assert.deepEqual((requested.payload.orderNumbers as string[]).sort(), checkout.orders.map(o => o.orderNumber).sort());
    assert.equal(requested.payload.dueAt, checkout.orders[0].paymentDueAt);

    // Người mua không tự xác nhận được đơn VietQR.
    assert.equal((await call(buyer, 'POST', `/me/checkouts/${checkout.id}/pay`)).json().error.code, 'PAYMENT_VIA_BANK');
    const succeeded = {
      checkoutId: checkout.id, amount: requested.payload.amount, provider: 'payos', reference: 'FT123', paidAt: new Date().toISOString(),
    };
    await ctx.deliver(PAYMENT_SUCCEEDED, succeeded);
    await ctx.deliver(PAYMENT_SUCCEEDED, succeeded);
    const paid = (await call(buyer, 'GET', `/me/checkouts/${checkout.id}`)).json().checkout as CheckoutDto;
    assert.ok(paid.orders.every(o => o.status === 'PENDING' && o.paidAt && o.paymentDueAt === null));
    assert.deepEqual(paid.orders[0].events.map(event => event.type), ['CREATED', 'PAYMENT_SUCCEEDED']);
    assert.equal((await call(shopA, 'GET', '/seller/orders')).json().orders.length, 1);
    assert.equal((await ctx.takeEvents()).length, 0);
  });

  test('thẻ: người mua bấm thanh toán (cổng giả lập); bấm lại không ghi thêm', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }], { paymentMethod: 'CARD' });
    assert.equal((await call(otherBuyer, 'POST', `/me/checkouts/${checkout.id}/pay`)).statusCode, 404);
    const paid = (await call(buyer, 'POST', `/me/checkouts/${checkout.id}/pay`)).json().checkout as CheckoutDto;
    assert.ok(paid.orders.every(o => o.status === 'PENDING' && o.paidAt));
    assert.equal((await call(buyer, 'POST', `/me/checkouts/${checkout.id}/pay`)).statusCode, 200);
    assert.equal((await ctx.takeEvents()).length, 0);
  });

  test('tiền về sau khi đơn đã hủy vì quá hạn: báo payment cần hoàn tiền', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }], { paymentMethod: 'VIETQR' });
    await expireUnpaidOrders(ctx.db, new Date(Date.now() + ctx.config.paymentTimeoutMs + 1000));
    await ctx.takeEvents();
    await ctx.deliver(PAYMENT_SUCCEEDED, {
      checkoutId: checkout.id, amount: checkout.orders[0].total, provider: 'payos', reference: 'FT9', paidAt: new Date().toISOString(),
    });
    const events = await ctx.takeEvents();
    assert.deepEqual(events.map(event => [event.type, event.payload.checkoutId]), [[PAYMENT_REFUND_REQUIRED, checkout.id]]);
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders[0].status, 'CANCELLED');
  });

  for (const [who, cancel] of [
    ['người mua', (id: string) => call(buyer, 'POST', `/me/orders/${id}/cancel`)],
    ['shop', (id: string) => setStatus(shopA, id, 'CANCELLED')],
  ] as const) {
    test(`${who} hủy đơn đã thanh toán: yêu cầu hoàn đúng số tiền một lần, hoàn xong ghi vào đơn`, async () => {
      const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }, { productId: 'p-b', quantity: 1 }], { paymentMethod: 'CARD' });
      await call(buyer, 'POST', `/me/checkouts/${checkout.id}/pay`);
      const order = checkout.orders.find(o => o.sellerId === 'shop-a')!;
      const cancelled = await cancel(order.id);
      assert.equal(cancelled.statusCode, 200, cancelled.body);
      assert.deepEqual(cancelled.json().order.refund, { amount: order.total, refundedAt: null });
      await cancel(order.id);
      const refunds = (await ctx.takeEvents()).filter(event => event.type === ORDER_REFUND_REQUIRED);
      assert.deepEqual(refunds.map(event => ({ ...event.payload, reason: undefined })), [{
        orderId: order.id, checkoutId: checkout.id, orderNumber: order.orderNumber, buyerId: 'buyer', paymentMethod: 'CARD',
        amount: order.total, reason: undefined,
      }]);

      const refundedAt = new Date().toISOString();
      await ctx.deliver(ORDER_REFUNDED, { orderId: order.id, refundedAt });
      await ctx.deliver(ORDER_REFUNDED, { orderId: order.id, refundedAt });
      const orders = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
      const done = orders.find(o => o.id === order.id)!;
      assert.deepEqual(done.refund, { amount: order.total, refundedAt });
      assert.equal(done.events.filter(event => event.type === 'REFUNDED').length, 1);
      // Đơn của shop khác không bị ảnh hưởng.
      assert.equal(orders.find(o => o.id !== order.id)!.refund, null);
    });
  }

  test('hủy đơn chưa thanh toán: không hoàn tiền', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }], { paymentMethod: 'CARD' });
    const cancelled = await call(buyer, 'POST', `/me/orders/${checkout.orders[0].id}/cancel`);
    assert.equal(cancelled.json().order.refund, null);
    assert.deepEqual((await ctx.takeEvents()).map(event => event.type), [ORDER_CANCELLED]);
  });

  test('VietQR nhiều shop: hủy một đơn trước khi quét mã rồi trả đủ tổng tiền thì được hoàn phần đã hủy', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }, { productId: 'p-b', quantity: 1 }], { paymentMethod: 'VIETQR' });
    const [dropped, kept] = checkout.orders;
    await call(buyer, 'POST', `/me/orders/${dropped.id}/cancel`);
    await ctx.takeEvents();
    const payment = {
      checkoutId: checkout.id, amount: dropped.total + kept.total, provider: 'payos', reference: 'FT5', paidAt: new Date().toISOString(),
    };
    await ctx.deliver(PAYMENT_SUCCEEDED, payment);
    await ctx.deliver(PAYMENT_SUCCEEDED, payment);
    assert.deepEqual((await ctx.takeEvents()).map(event => [event.type, event.payload.orderId, event.payload.amount]),
      [[ORDER_REFUND_REQUIRED, dropped.id, dropped.total]]);
    const orders = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
    assert.equal(orders.find(o => o.id === kept.id)!.status, 'PENDING');
    assert.deepEqual(orders.find(o => o.id === dropped.id)!.refund, { amount: dropped.total, refundedAt: null });
  });

  test('quá hạn thanh toán: tự hủy và báo kho trả hàng; không thanh toán được nữa', async () => {
    const checkout = await placeOrder([{ productId: 'p-a', quantity: 1 }], { paymentMethod: 'CARD' });
    const [order] = checkout.orders;
    assert.equal(await expireUnpaidOrders(ctx.db, new Date(Date.now() + 60_000)), 0);
    assert.equal(await expireUnpaidOrders(ctx.db, new Date(Date.now() + ctx.config.paymentTimeoutMs + 1000)), 1);
    assert.deepEqual(await ctx.takeEvents(), [{
      type: ORDER_CANCELLED, payload: { orderId: order.id, checkoutId: checkout.id, sellerId: 'shop-a', reason: 'PAYMENT_EXPIRED' },
    }]);
    const [expired] = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
    assert.equal(expired.status, 'CANCELLED');
    assert.equal(expired.events.at(-1)!.type, 'PAYMENT_EXPIRED');
    assert.equal((await call(buyer, 'POST', `/me/checkouts/${checkout.id}/pay`)).json().error.code, 'PAYMENT_NOT_ALLOWED');
  });
});

describe('xử lý đơn và đổi trả', () => {
  const orderOf = async (quantity = 2) => (await placeOrder([{ productId: 'p-a', quantity }])).orders[0].id;

  test('chỉ shop của đơn được xử lý; bàn giao và giao thành công báo cho core', async () => {
    const id = await orderOf();
    assert.equal((await setStatus(shopB, id, 'PACKING')).statusCode, 404);
    assert.equal((await setStatus(shopA, id, 'SHIPPED')).statusCode, 409);
    assert.equal((await setStatus(shopA, id, 'PACKING')).statusCode, 200);
    assert.equal((await setStatus(shopA, id, 'SHIPPED')).statusCode, 200);
    const delivered = await setStatus(shopA, id, 'DELIVERED');
    assert.deepEqual(delivered.json().order.events.map((e: { status: string }) => e.status),
      ['PENDING', 'PACKING', 'SHIPPED', 'DELIVERED']);
    assert.equal((await setStatus(shopA, id, 'CANCELLED')).statusCode, 409);

    const checkoutId = delivered.json().order.checkoutId;
    const events = await ctx.takeEvents();
    const settlement = events[1].payload.settlement as Record<string, unknown>;
    assert.deepEqual(events, [
      { type: ORDER_SHIPPED, payload: { orderId: id, checkoutId, sellerId: 'shop-a' } },
      { type: ORDER_DELIVERED, payload: { orderId: id, buyerId: 'buyer', productIds: ['p-a'], settlement } },
    ]);
    // Payment ghi doanh thu của shop: tổng người mua trả (2 × 100.000 + phí vận chuyển 30.000), phí sàn trên tiền hàng.
    assert.deepEqual({ ...settlement, deliveredAt: undefined }, {
      sellerId: 'shop-a', shopName: 'Shop A', orderNumber: delivered.json().order.orderNumber, total: 230_000, subtotal: 200_000,
      commissionRate: 8, paymentMethod: 'COD', deliveredAt: undefined,
    });
    assert.deepEqual((await call(shopA, 'GET', '/seller/orders')).json().orders.map((o: { id: string }) => o.id), [id]);
    assert.equal((await call(shopB, 'GET', '/seller/orders')).json().orders.length, 0);
  });

  test('người mua chỉ hủy được đơn chưa được xác nhận; hủy báo kho trả hàng', async () => {
    const id = await orderOf();
    assert.equal((await call(otherBuyer, 'POST', `/me/orders/${id}/cancel`)).statusCode, 404);
    const cancelled = await call(buyer, 'POST', `/me/orders/${id}/cancel`);
    assert.equal(cancelled.json().order.status, 'CANCELLED');
    const [event] = await ctx.takeEvents();
    assert.equal(event.type, ORDER_CANCELLED);
    assert.equal(event.payload.reason, 'BUYER');

    const other = await orderOf(1);
    await setStatus(shopA, other, 'PACKING');
    assert.equal((await call(buyer, 'POST', `/me/orders/${other}/cancel`)).statusCode, 409);
    assert.equal((await setStatus(shopA, other, 'CANCELLED')).statusCode, 200);
    assert.equal((await ctx.takeEvents()).at(-1)!.payload.reason, 'SELLER');
  });

  test('trả hàng: kiểm tra điều kiện, duyệt thì báo kho, kho nhập xong ghi nhật ký', async () => {
    const id = await orderOf(2);
    const ask = (body: object) => call(buyer, 'POST', `/me/orders/${id}/returns`, body);
    const valid = { items: [{ productId: 'p-a', quantity: 1 }], reason: 'Sản phẩm lỗi' };
    assert.equal((await ask(valid)).statusCode, 409); // chưa giao

    for (const status of ['PACKING', 'SHIPPED', 'DELIVERED']) await setStatus(shopA, id, status);
    assert.equal((await ask({ ...valid, items: [{ productId: 'p-a', quantity: 3 }] })).statusCode, 400);
    assert.equal((await ask({ ...valid, items: [{ productId: 'p-a', quantity: 0 }] })).statusCode, 400);
    const created = await ask(valid);
    assert.equal(created.statusCode, 201);
    const ret = created.json().order.returns[0];
    assert.equal(ret.refundAmount, 100_000);
    assert.equal((await ask(valid)).statusCode, 409);
    await ctx.takeEvents();

    const resolve = (who: Session) => call(who, 'POST', `/seller/returns/${ret.id}/resolve`, { approve: true });
    assert.equal((await resolve(shopB)).statusCode, 404);
    const approved = await resolve(shopA);
    assert.equal(approved.json().order.returns[0].status, 'APPROVED');
    assert.equal((await resolve(shopA)).statusCode, 409);
    const events = await ctx.takeEvents();
    assert.deepEqual(events.map(item => item.type).sort(), [ORDER_REFUND_REQUIRED, ORDER_RETURN_APPROVED].sort());
    assert.deepEqual({ ...events.find(item => item.type === ORDER_REFUND_REQUIRED)!.payload, reason: undefined }, {
      orderId: id, returnId: ret.id, checkoutId: approved.json().order.checkoutId, orderNumber: approved.json().order.orderNumber,
      buyerId: 'buyer', paymentMethod: 'COD', amount: 100_000, reason: undefined,
    });
    assert.deepEqual(events.find(item => item.type === ORDER_RETURN_APPROVED), {
      type: ORDER_RETURN_APPROVED,
      payload: {
        orderId: id, returnId: ret.id, items: [{ productId: 'p-a', title: 'Nồi chiên', quantity: 1 }],
        refund: { sellerId: 'shop-a', amount: 100_000, goodsAmount: 100_000, commissionRate: 8 },
      },
    });

    await ctx.restocked(id, ret.id, [{ productId: 'p-a', title: 'Nồi chiên', quantity: 1 }]);
    const [order] = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
    assert.deepEqual(order.events.slice(-2).map(e => e.type), ['RETURN_APPROVED', 'RESTOCKED']);
    assert.equal(order.events.at(-1)!.note, 'Nồi chiên +1');
    assert.equal(order.returns[0].refundedAt, null);

    // Quản trị viên hoàn tiền xong: ghi vào đúng yêu cầu trả hàng, một lần.
    const refundedAt = new Date().toISOString();
    await ctx.deliver(ORDER_REFUNDED, { orderId: id, returnId: ret.id, refundedAt });
    await ctx.deliver(ORDER_REFUNDED, { orderId: id, returnId: ret.id, refundedAt });
    const [refunded] = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
    assert.equal(refunded.returns[0].refundedAt, refundedAt);
    assert.equal(refunded.refund, null);
    assert.deepEqual(refunded.events.slice(-2).map(e => e.type), ['RESTOCKED', 'REFUNDED']);
  });

  test('sự kiện cho thông báo mang nội dung đơn để viết email', async () => {
    const id = await orderOf(2);
    const [created] = (await ctx.takeEvents({ all: true })).filter(item => item.type === ORDER_STATUS_CHANGED && item.payload.orderId === id);
    const { shipTo, ...order } = created.payload.order as Record<string, unknown>;
    assert.deepEqual(order, {
      items: [{ title: 'Nồi chiên', variant: null, quantity: 2, unitPrice: 100_000 }],
      subtotal: 200_000, shippingFee: 30_000, discount: 0, paymentMethod: 'COD', paymentDueAt: null, shipment: null,
    });
    assert.match(String(shipTo), /^[^,]+, \d+, /);
  });

  test('trả hàng ở đơn có mã giảm giá: hoàn theo số thật trả, kể cả yêu cầu cũ lưu giá gốc', async () => {
    for (const [quantity, amount] of [[1, 85_000], [2, 170_000]]) {
      const id = await orderOf(2);
      // Đơn 200.000 giảm 30.000 tiền hàng và 10.000 phí giao (phí giao không ảnh hưởng tiền hoàn).
      await ctx.db.query(
        `UPDATE ordering.orders SET discount = 30000, shipping_discount = 10000, total = total - 40000 WHERE id = $1`, [id]);
      for (const status of ['PACKING', 'SHIPPED', 'DELIVERED']) await setStatus(shopA, id, status);
      const created = await call(buyer, 'POST', `/me/orders/${id}/returns`,
        { items: [{ productId: 'p-a', quantity }], reason: 'Sản phẩm lỗi' });
      const ret = created.json().order.returns[0];
      assert.equal(ret.refundAmount, amount);
      await ctx.db.query(`UPDATE ordering.returns SET refund_amount = $2 WHERE id = $1`, [ret.id, 100_000 * quantity]);
      await ctx.takeEvents();

      const approved = await call(shopA, 'POST', `/seller/returns/${ret.id}/resolve`, { approve: true });
      assert.equal(approved.json().order.returns[0].refundAmount, amount);
      const events = await ctx.takeEvents();
      assert.equal(events.find(item => item.type === ORDER_REFUND_REQUIRED)!.payload.amount, amount);
      assert.deepEqual(events.find(item => item.type === ORDER_RETURN_APPROVED)!.payload.refund,
        { sellerId: 'shop-a', amount, goodsAmount: 100_000 * quantity, commissionRate: 8 });
    }
  });

  test('trả hàng theo phân loại: hoàn đúng giá phân loại đã mua, kho nhập lại đúng phân loại', async () => {
    const [order] = (await placeOrder([
      { productId: 'p-a', quantity: 2, variant: 'Nhỏ' }, { productId: 'p-a', quantity: 1, variant: 'Lớn' },
    ])).orders;
    assert.deepEqual(order.items.map(item => [item.variant, item.unitPrice, item.quantity]), [['Nhỏ', 100_000, 2], ['Lớn', 150_000, 1]]);
    for (const status of ['PACKING', 'SHIPPED', 'DELIVERED']) await setStatus(shopA, order.id, status);
    const [, delivered] = await ctx.takeEvents();
    assert.deepEqual(delivered.payload.productIds, ['p-a']);

    const ask = (items: object[]) => call(buyer, 'POST', `/me/orders/${order.id}/returns`, { items, reason: 'Không vừa' });
    // Không nêu phân loại, phân loại lạ, chọn trùng, hoặc quá số đã mua của phân loại đó đều bị từ chối.
    assert.equal((await ask([{ productId: 'p-a', quantity: 1 }])).statusCode, 400);
    assert.equal((await ask([{ productId: 'p-a', variant: 'Vừa', quantity: 1 }])).statusCode, 400);
    assert.equal((await ask([{ productId: 'p-a', variant: 'Lớn', quantity: 2 }])).statusCode, 400);
    assert.equal((await ask([
      { productId: 'p-a', variant: 'Nhỏ', quantity: 1 }, { productId: 'p-a', variant: 'Nhỏ', quantity: 1 },
    ])).statusCode, 400);

    const created = await ask([{ productId: 'p-a', variant: 'Nhỏ', quantity: 1 }, { productId: 'p-a', variant: 'Lớn', quantity: 1 }]);
    assert.equal(created.statusCode, 201, created.body);
    const ret = (created.json().order as OrderDto).returns[0];
    assert.equal(ret.refundAmount, 250_000);
    assert.deepEqual(ret.items.map(item => [item.variant, item.unitPrice, item.quantity]), [['Lớn', 150_000, 1], ['Nhỏ', 100_000, 1]]);
    assert.match((created.json().order as OrderDto).events.at(-1)!.note!, /Nồi chiên \(Lớn\) x1, Nồi chiên \(Nhỏ\) x1|Nồi chiên \(Nhỏ\) x1, Nồi chiên \(Lớn\) x1/);
    await ctx.takeEvents();

    assert.equal((await call(shopA, 'POST', `/seller/returns/${ret.id}/resolve`, { approve: true })).statusCode, 200);
    const [event] = await ctx.takeEvents();
    assert.deepEqual(event.payload, {
      orderId: order.id, returnId: ret.id, items: [
        { productId: 'p-a', title: 'Nồi chiên', quantity: 1, variant: 'Lớn' },
        { productId: 'p-a', title: 'Nồi chiên', quantity: 1, variant: 'Nhỏ' },
      ],
      refund: { sellerId: 'shop-a', amount: 250_000, goodsAmount: 250_000, commissionRate: 8 },
    });
    await ctx.restocked(order.id, ret.id, event.payload.items as object[]);
    const [restocked] = (await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[];
    assert.equal(restocked.events.at(-1)!.note, 'Nồi chiên (Lớn) +1, Nồi chiên (Nhỏ) +1');
  });

  test('mỗi người chỉ thấy đơn của mình; danh sách toàn sàn chỉ dành cho quản trị', async () => {
    await orderOf(1);
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders.length, 1);
    assert.equal((await call(otherBuyer, 'GET', '/me/orders')).json().orders.length, 0);
    assert.equal((await call(buyer, 'GET', '/admin/orders')).statusCode, 403);
    assert.equal((await call(admin, 'GET', '/admin/orders')).json().orders.length, 1);
  });
});

describe('vận đơn', () => {
  /** Đơn đã đóng gói của người mua, sẵn sàng bàn giao. */
  const packed = async (extra: object = {}) => {
    const [{ id }] = (await placeOrder([{ productId: 'p-a', quantity: 2 }], extra)).orders;
    await setStatus(shopA, id, 'PACKING');
    await ctx.takeEvents({ all: true });
    return id;
  };
  const shipped = async (shipment?: object, extra?: object) => {
    const id = await packed(extra);
    const res = await setStatus(shopA, id, 'SHIPPED', shipment);
    assert.equal(res.statusCode, 200, res.body);
    await ctx.takeEvents({ all: true });
    return id;
  };
  const progress = (who: Session, id: string, body: object) => call(who, 'POST', `/seller/orders/${id}/shipment/progress`, body);
  const received = (who: Session, id: string) => call(who, 'POST', `/me/orders/${id}/received`);
  const orderNow = async (id: string) => ((await call(buyer, 'GET', '/me/orders')).json().orders as OrderDto[]).find(order => order.id === id)!;

  test('bàn giao phải có vận đơn hợp lệ; đơn và thông báo mang vận đơn', async () => {
    const id = await packed();
    assert.equal((await call(shopA, 'POST', `/seller/orders/${id}/status`, { status: 'SHIPPED' })).statusCode, 400);
    for (const bad of [{ carrier: 'GHN' }, { carrier: 'GHN', trackingCode: 'abc' }, { carrier: 'GHN', trackingCode: 'mã <b>' }, { carrier: 'KHAC', trackingCode: 'ABC12345' }]) {
      assert.equal((await setStatus(shopA, id, 'SHIPPED', bad)).statusCode, 400, JSON.stringify(bad));
    }
    assert.equal((await orderNow(id)).status, 'PACKING');
    assert.equal((await orderNow(id)).shipment, null);

    const res = await setStatus(shopA, id, 'SHIPPED', { carrier: 'GHN', trackingCode: ' ghn-12345 ' });
    const order = res.json().order as OrderDto;
    assert.deepEqual(order.shipment, { carrier: 'GHN', trackingCode: 'GHN-12345', stage: 'HANDED_OVER', automatic: false });
    assert.equal(order.events.at(-1)!.note, 'Giao Hàng Nhanh (GHN) · GHN-12345');
    const notice = (await ctx.takeEvents({ all: true })).find(event => event.type === ORDER_STATUS_CHANGED)!
      .payload as unknown as OrderStatusChangedPayload;
    assert.deepEqual(notice.order!.shipment, {
      carrier: 'Giao Hàng Nhanh (GHN)', trackingCode: 'GHN-12345', stage: 'HANDED_OVER',
      trackUrl: 'https://donhang.ghn.vn/?order_code=GHN-12345',
    });
  });

  test('shop tự giao không cần mã; sửa vận đơn khi đang giao, chỉ shop của đơn', async () => {
    const id = await shipped({ carrier: 'SELF', trackingCode: 'bo-qua-ma-nay' });
    assert.deepEqual((await orderNow(id)).shipment, { carrier: 'SELF', trackingCode: null, stage: 'HANDED_OVER', automatic: false });
    const edit = (who: Session, body: object) => call(who, 'PUT', `/seller/orders/${id}/shipment`, body);
    assert.equal((await edit(shopB, SHIPMENT)).statusCode, 404);
    assert.equal((await edit(buyer, SHIPMENT)).statusCode, 403);
    assert.equal((await edit(shopA, { carrier: 'GHTK' })).statusCode, 400);
    const edited = (await edit(shopA, SHIPMENT)).json().order as OrderDto;
    assert.equal(edited.shipment!.trackingCode, 'GHN123456');
    assert.equal(edited.events.at(-1)!.type, 'SHIPMENT_UPDATED');
    // Gửi lại y hệt không ghi thêm nhật ký.
    assert.equal(((await edit(shopA, SHIPMENT)).json().order as OrderDto).events.length, edited.events.length);
    assert.equal((await edit(shopA, { carrier: 'NEXTSHIP' })).statusCode, 200);
    await setStatus(shopA, id, 'DELIVERED');
    assert.equal((await edit(shopA, SHIPMENT)).json().error.code, 'NOT_SHIPPED');
  });

  test('hành trình: cập nhật chặng ghi vào nhật ký và báo người mua; giao thất bại phải có lý do', async () => {
    const id = await packed();
    assert.equal((await progress(shopA, id, { stage: 'IN_TRANSIT' })).json().error.code, 'NOT_SHIPPED');
    await setStatus(shopA, id, 'SHIPPED');
    await ctx.takeEvents({ all: true });
    assert.equal((await progress(shopB, id, { stage: 'IN_TRANSIT' })).statusCode, 404);
    assert.equal((await progress(shopA, id, { stage: 'HANDED_OVER' })).statusCode, 400);
    assert.equal((await progress(shopA, id, { stage: 'DELIVERY_FAILED', note: '  ' })).statusCode, 400);
    await progress(shopA, id, { stage: 'IN_TRANSIT', note: 'Kho Hà Nội' });
    await progress(shopA, id, { stage: 'IN_TRANSIT' }); // bấm trùng
    await progress(shopA, id, { stage: 'OUT_FOR_DELIVERY' });
    await progress(shopA, id, { stage: 'DELIVERY_FAILED', note: 'Không gọi được' });
    const order = await orderNow(id);
    assert.equal(order.status, 'SHIPPED');
    assert.equal(order.shipment!.stage, 'DELIVERY_FAILED');
    assert.deepEqual(order.events.filter(event => event.type === 'SHIPMENT_UPDATED').map(event => [event.label, event.note]), [
      ['Đang vận chuyển', 'Kho Hà Nội'], ['Đang giao tới người nhận', null], ['Giao không thành công', 'Không gọi được'],
    ]);
    const stages = (await ctx.takeEvents({ all: true }))
      .map(event => (event.payload as unknown as OrderStatusChangedPayload).order!.shipment!.stage);
    assert.deepEqual(stages, ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED']);
  });

  test('người mua xác nhận đã nhận hàng: chỉ đơn của mình, đang giao; tính doanh thu cho shop một lần', async () => {
    const id = await packed();
    assert.equal((await received(buyer, id)).statusCode, 409);
    await setStatus(shopA, id, 'SHIPPED');
    assert.equal((await received(otherBuyer, id)).statusCode, 404);
    await ctx.takeEvents({ all: true });
    const order = (await received(buyer, id)).json().order as OrderDto;
    assert.equal(order.status, 'DELIVERED');
    assert.equal(order.events.at(-1)!.actor, 'BUYER');
    assert.equal((await received(buyer, id)).statusCode, 200);
    assert.deepEqual((await ctx.takeEvents()).map(event => event.type), [ORDER_DELIVERED]);
  });

  test('đơn đang giao chỉ hủy được khi giao không thành công; hàng về kho, đơn trả trước được hoàn tiền', async () => {
    const id = await shipped();
    const early = await setStatus(shopA, id, 'CANCELLED');
    assert.equal(early.json().error.code, 'INVALID_TRANSITION');
    assert.equal((await call(buyer, 'POST', `/me/orders/${id}/cancel`)).statusCode, 409);
    await ctx.db.query(`UPDATE ordering.orders SET paid_at = now() WHERE id = $1`, [id]);
    await progress(shopA, id, { stage: 'DELIVERY_FAILED', note: 'Khách hẹn lại nhiều lần' });
    await ctx.takeEvents({ all: true });
    const order = (await setStatus(shopA, id, 'CANCELLED')).json().order as OrderDto;
    assert.equal(order.status, 'CANCELLED');
    assert.equal(order.refund!.amount, 230_000);
    const events = await ctx.takeEvents();
    assert.deepEqual(events.map(event => event.type), [ORDER_CANCELLED, ORDER_REFUND_REQUIRED]);
    assert.equal(events[0].payload.reason, 'DELIVERY_FAILED');
    // COD chưa thu tiền thì không có gì để hoàn.
    const cod = await shipped();
    await progress(shopA, cod, { stage: 'DELIVERY_FAILED', note: 'Từ chối nhận' });
    await ctx.takeEvents({ all: true });
    assert.equal(((await setStatus(shopA, cod, 'CANCELLED')).json().order as OrderDto).refund, null);
    assert.deepEqual((await ctx.takeEvents()).map(event => event.type), [ORDER_CANCELLED]);
  });

  test('NextShip giả lập: tự sinh mã, hành trình tự chạy tới khi giao xong', async () => {
    const id = await shipped({ carrier: 'NEXTSHIP' });
    const step = { stepMs: 60_000 };
    const start = await orderNow(id);
    assert.deepEqual(start.shipment, {
      carrier: 'NEXTSHIP', trackingCode: start.orderNumber.replace('NX', 'NS').replaceAll('-', ''), stage: 'HANDED_OVER', automatic: true,
    });
    assert.equal(await advanceSandboxShipments(ctx.db, step), 0); // chưa đến hạn
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    assert.equal(await advanceSandboxShipments(ctx.db, step, at(5)), 1);
    assert.equal((await orderNow(id)).shipment!.stage, 'IN_TRANSIT');
    assert.equal(await advanceSandboxShipments(ctx.db, step, at(5.5)), 0);
    assert.equal(await advanceSandboxShipments(ctx.db, step, at(10)), 1);
    assert.equal((await orderNow(id)).shipment!.stage, 'OUT_FOR_DELIVERY');
    // Hai bản service quét cùng lúc vẫn chỉ giao một lần.
    const counts = await Promise.all([0, 1].map(() => advanceSandboxShipments(ctx.db, step, at(20))));
    assert.deepEqual(counts.sort(), [0, 1]);
    const done = await orderNow(id);
    assert.equal(done.status, 'DELIVERED');
    assert.equal(done.shipment!.automatic, false);
    assert.equal(await advanceSandboxShipments(ctx.db, step, at(30)), 0);
    assert.deepEqual((await ctx.takeEvents()).map(event => event.type), [ORDER_DELIVERED]);
  });

  test('NextShip: shop cập nhật tay thì thôi tự chạy; tắt giả lập thì không chọn được', async () => {
    const id = await shipped({ carrier: 'NEXTSHIP' });
    await progress(shopA, id, { stage: 'DELIVERY_FAILED', note: 'Thử giao thất bại' });
    assert.equal((await orderNow(id)).shipment!.automatic, false);
    assert.equal(await advanceSandboxShipments(ctx.db, { stepMs: 1 }, new Date(Date.now() + 3_600_000)), 0);

    assert.ok((await call(shopA, 'GET', '/seller/orders/carriers')).json().carriers.includes('NEXTSHIP'));
    assert.equal((await call(buyer, 'GET', '/seller/orders/carriers')).statusCode, 403);
    const real = await createTestContext({ config: { shippingSandbox: null } });
    try {
      const seller = await real.signIn('shop-a', 'SELLER');
      const { carriers } = (await real.app.inject({ url: '/seller/orders/carriers', headers: seller.headers })).json();
      assert.deepEqual(carriers, ['GHN', 'GHTK', 'VIETTEL_POST', 'JT', 'SPX', 'SELF']);
      const other = await packed();
      const res = await real.app.inject({
        method: 'POST', url: `/seller/orders/${other}/status`, headers: seller.headers, payload: { status: 'SHIPPED', shipment: { carrier: 'NEXTSHIP' } },
      });
      assert.equal(res.json().error.code, 'CARRIER_UNAVAILABLE');
      assert.equal((await orderNow(other)).status, 'PACKING');
    } finally {
      await real.close();
    }
  });
});
