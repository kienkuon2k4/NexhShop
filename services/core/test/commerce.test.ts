import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { UserRole } from '@nextshop/contracts';
import { hashPassword } from '../src/modules/identity/passwords.ts';
import { createAddress, createUser } from '../src/modules/identity/repository.ts';
import { upsertVoucher } from '../src/modules/promotions/repository.ts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
let passwordHash: string;
before(async () => {
  ctx = await createTestContext();
  passwordHash = await hashPassword('matkhau123');
});
after(async () => { await ctx.close(); });

type Session = { id: string; cookies: Record<string, string> };
let admin: Session, shopA: Session, shopB: Session, buyer: Session, otherBuyer: Session;
let addressId: string;

async function account(id: string, role: UserRole): Promise<Session> {
  const email = `${id}@test.vn`;
  await createUser(ctx.db, { id, email, name: `Tài khoản ${id}`, role, passwordHash });
  const res = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'matkhau123' } });
  assert.equal(res.statusCode, 200);
  return { id, cookies: sessionCookie(res) };
}

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, cookies: who?.cookies });

const product = (extra: object = {}) => ({
  title: 'Nồi chiên thử nghiệm', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 5,
  image: 'https://example.com/a.jpg', bulletPoints: ['Bền'], ...extra,
});

const stockOf = async (id: string) => {
  const { rows } = await ctx.db.query<{ on_hand: number; reserved: number }>(
    'SELECT on_hand, reserved FROM catalog.products WHERE id = $1', [id]);
  return rows[0];
};

const checkout = (who: Session, items: object[], extra: object = {}) =>
  call(who, 'POST', '/orders/checkout', {
    checkoutId: randomUUID(), items, addressId, paymentMethod: 'COD', ...extra,
  });

beforeEach(async () => {
  await ctx.reset();
  admin = await account('admin', 'ADMIN');
  shopA = await account('shop-a', 'SELLER');
  shopB = await account('shop-b', 'SELLER');
  buyer = await account('buyer', 'CUSTOMER');
  otherBuyer = await account('buyer-2', 'CUSTOMER');
  const address = await createAddress(ctx.db, 'buyer', {
    receiverName: 'Người Mua', phone: '0988123456', addressLine: 'Số 1 Cầu Giấy', ward: 'Quan Hoa',
    district: 'Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
  });
  addressId = address[0].id;
  await createShop(ctx.db, { sellerId: 'shop-a', shopName: 'Shop A', category: 'giadung' });
  await createShop(ctx.db, { sellerId: 'shop-b', shopName: 'Shop B', category: 'thoitrang' });
  assert.equal((await call(shopA, 'PUT', '/catalog/products/p-a', product({ shopName: 'Shop A' }))).statusCode, 200);
  assert.equal((await call(shopB, 'PUT', '/catalog/products/p-b', product({ price: 300_000, shopName: 'Shop B' }))).statusCode, 200);
});

describe('danh mục', () => {
  test('người bán chỉ sửa sản phẩm của mình; PUT không đặt được flash sale hay nhãn tài trợ', async () => {
    assert.equal((await call(shopB, 'PUT', '/catalog/products/p-a', product({ price: 1 }))).statusCode, 403);
    assert.equal((await call(buyer, 'PUT', '/catalog/products/p-x', product())).statusCode, 403);
    assert.equal((await call(null, 'PUT', '/catalog/products/p-x', product())).statusCode, 401);

    const own = await call(shopA, 'PUT', '/catalog/products/p-a',
      product({ isFlashSale: true, flashSalePrice: 1_000, isSponsored: true }));
    assert.equal(own.json().product.isFlashSale, false);
    assert.equal(own.json().product.isSponsored, false);
    const byAdmin = await call(admin, 'PUT', '/catalog/products/p-a', product({ isFlashSale: true, flashSalePrice: 80_000 }));
    assert.equal(byAdmin.json().product.isFlashSale, false);
    assert.equal(byAdmin.json().product.sellerId, 'shop-a');

    const list = (await call(null, 'GET', '/catalog/products')).json().products;
    assert.deepEqual(list.map((p: { id: string }) => p.id).sort(), ['p-a', 'p-b']);
    assert.equal(list.find((p: { id: string }) => p.id === 'p-a').image, 'https://example.com/a.jpg');
  });

  test('nhập kho, ngưỡng tồn thấp và xóa mềm', async () => {
    const res = await call(shopA, 'POST', '/catalog/products/p-a/stock', { delta: 10 });
    assert.equal(res.json().product.stockQuantity, 15);
    assert.equal((await call(shopA, 'POST', '/catalog/products/p-a/stock', { delta: -100 })).statusCode, 409);
    const threshold = await call(shopA, 'PUT', '/catalog/products/p-a/low-stock-threshold', { threshold: 20 });
    assert.equal(threshold.json().product.lowStockThreshold, 20);
    assert.equal((await call(shopB, 'DELETE', '/catalog/products/p-a')).statusCode, 403);
    assert.equal((await call(shopA, 'DELETE', '/catalog/products/p-a')).statusCode, 204);
    const list = (await call(null, 'GET', '/catalog/products')).json().products;
    assert.deepEqual(list.map((p: { id: string }) => p.id), ['p-b']);
  });
});

describe('đặt hàng', () => {
  test('giá lấy từ server, tách đơn theo shop, giữ hàng và áp voucher', async () => {
    await upsertVoucher(ctx.db, {
      code: 'GIAM40K', title: 'Giảm 40k', sellerId: null, shopName: null, discountType: 'FIXED', discountValue: 40_000,
      minOrderValue: 0, maxDiscountAmount: null, freeshipMaxAmount: null, usageLimit: 1,
      startsAt: '2020-01-01T00:00:00Z', endsAt: '2100-01-01T00:00:00Z',
    });
    const res = await checkout(buyer, [
      { productId: 'p-a', quantity: 2, price: 1 },
      { productId: 'p-b', quantity: 1 },
    ], { voucherCode: 'giam40k', expectedTotal: 500_000 - 40_000 + 60_000 });
    assert.equal(res.statusCode, 201, res.body);
    const orders = res.json().orders;
    assert.equal(orders.length, 2);
    const a = orders.find((o: { sellerId: string }) => o.sellerId === 'shop-a');
    assert.equal(a.subtotal, 200_000);
    assert.equal(a.discount, 16_000);
    assert.equal(a.total, 200_000 - 16_000 + 30_000);
    assert.equal(a.shopName, 'Shop A');
    assert.equal(a.items[0].unitPrice, 100_000);
    assert.equal(a.shippingAddress.receiverName, 'Người Mua');
    assert.equal(a.events[0].type, 'CREATED');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 2 });

    // Voucher chỉ còn 1 lượt và đã dùng.
    const again = await checkout(buyer, [{ productId: 'p-a', quantity: 1 }], { voucherCode: 'GIAM40K' });
    assert.equal(again.statusCode, 400);
    assert.match(again.json().error.message, /hết lượt/);
  });

  test('lưu sản phẩm với số tồn cũ trên màn hình không ghi đè hàng đã giữ cho đơn', async () => {
    assert.equal((await checkout(buyer, [{ productId: 'p-a', quantity: 2 }])).statusCode, 201);
    const saved = await call(shopA, 'PUT', '/catalog/products/p-a', product({ stockQuantity: 5, title: 'Tên mới' }));
    assert.equal(saved.json().product.title, 'Tên mới');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 2 });
  });

  test('giá đổi so với client thì không tạo đơn và không giữ hàng', async () => {
    const res = await checkout(buyer, [{ productId: 'p-a', quantity: 1 }], { expectedTotal: 1 });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'PRICE_CHANGED');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders.length, 0);
  });

  test('không bán vượt tồn kho khi nhiều người đặt cùng lúc', async () => {
    const results = await Promise.all([buyer, otherBuyer, buyer, otherBuyer].map(async who => {
      if (who === otherBuyer) {
        const [address] = await createAddress(ctx.db, 'buyer-2', {
          receiverName: 'Người Thứ Hai', phone: '0988123457', addressLine: 'Số 2 Cầu Giấy', ward: 'Quan Hoa',
          district: 'Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
        }).then(list => list.filter(a => a.isDefault));
        return call(who, 'POST', '/orders/checkout', {
          checkoutId: randomUUID(), items: [{ productId: 'p-a', quantity: 2 }], addressId: address.id, paymentMethod: 'COD',
        });
      }
      return checkout(who, [{ productId: 'p-a', quantity: 2 }]);
    }));
    const codes = results.map(r => r.statusCode).sort();
    assert.deepEqual(codes, [201, 201, 409, 409]);
    assert.ok(results.filter(r => r.statusCode === 409).every(r => r.json().error.code === 'OUT_OF_STOCK'));
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 4 });
  });

  test('gửi lại cùng checkoutId không tạo đơn trùng; người khác không dùng lại được', async () => {
    const body = { checkoutId: randomUUID(), items: [{ productId: 'p-a', quantity: 1 }], addressId, paymentMethod: 'COD' };
    const first = await call(buyer, 'POST', '/orders/checkout', body);
    const second = await call(buyer, 'POST', '/orders/checkout', body);
    assert.equal(first.statusCode, 201);
    assert.deepEqual(second.json().orders.map((o: { id: string }) => o.id), first.json().orders.map((o: { id: string }) => o.id));
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 1 });
    assert.equal((await call(otherBuyer, 'POST', '/orders/checkout', body)).statusCode, 400); // địa chỉ không thuộc người này
  });

  test('từ chối địa chỉ của người khác, sản phẩm của chính mình và khách chưa đăng nhập', async () => {
    assert.equal((await checkout(otherBuyer, [{ productId: 'p-a', quantity: 1 }])).json().error.code, 'ADDRESS_NOT_FOUND');
    assert.equal((await call(null, 'POST', '/orders/checkout', {})).statusCode, 401);
    await createAddress(ctx.db, 'shop-a', {
      receiverName: 'Chủ Shop', phone: '0988123458', addressLine: 'Số 3 Cầu Giấy', ward: 'Quan Hoa',
      district: 'Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
    }).then(([address]) => { addressId = address.id; });
    assert.equal((await checkout(shopA, [{ productId: 'p-a', quantity: 1 }])).json().error.code, 'OWN_PRODUCT');
  });
});

describe('xử lý đơn và đổi trả', () => {
  async function placeOrder(quantity = 2) {
    const res = await checkout(buyer, [{ productId: 'p-a', quantity }]);
    assert.equal(res.statusCode, 201, res.body);
    return res.json().orders[0].id as string;
  }
  const setStatus = (who: Session, id: string, status: string) =>
    call(who, 'POST', `/seller/orders/${id}/status`, { status });

  test('chỉ shop của đơn được xử lý; bàn giao vận chuyển trừ kho', async () => {
    const id = await placeOrder();
    assert.equal((await setStatus(shopB, id, 'PACKING')).statusCode, 404);
    assert.equal((await setStatus(shopA, id, 'SHIPPED')).statusCode, 409);
    assert.equal((await setStatus(shopA, id, 'PACKING')).statusCode, 200);
    assert.equal((await setStatus(shopA, id, 'SHIPPED')).statusCode, 200);
    assert.deepEqual(await stockOf('p-a'), { on_hand: 3, reserved: 0 });
    const delivered = await setStatus(shopA, id, 'DELIVERED');
    assert.deepEqual(delivered.json().order.events.map((e: { status: string }) => e.status),
      ['PENDING', 'PACKING', 'SHIPPED', 'DELIVERED']);
    assert.equal((await setStatus(shopA, id, 'CANCELLED')).statusCode, 409);

    const sellerOrders = (await call(shopA, 'GET', '/seller/orders')).json().orders;
    assert.deepEqual(sellerOrders.map((o: { id: string }) => o.id), [id]);
    assert.equal((await call(shopB, 'GET', '/seller/orders')).json().orders.length, 0);
  });

  test('người mua chỉ hủy được đơn đang chờ; hủy trả lại hàng đã giữ', async () => {
    const id = await placeOrder();
    assert.equal((await call(otherBuyer, 'POST', `/me/orders/${id}/cancel`)).statusCode, 404);
    const cancelled = await call(buyer, 'POST', `/me/orders/${id}/cancel`);
    assert.equal(cancelled.json().order.status, 'CANCELLED');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });

    const other = await placeOrder(1);
    await setStatus(shopA, other, 'PACKING');
    assert.equal((await call(buyer, 'POST', `/me/orders/${other}/cancel`)).statusCode, 409);
  });

  test('trả hàng: kiểm tra điều kiện, duyệt thì hoàn kho đúng một lần', async () => {
    const id = await placeOrder(2);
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

    const resolve = (who: Session) => call(who, 'POST', `/seller/returns/${ret.id}/resolve`, { approve: true });
    assert.equal((await resolve(shopB)).statusCode, 404);
    const approved = await resolve(shopA);
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.json().order.returns[0].status, 'APPROVED');
    assert.deepEqual(approved.json().order.events.slice(-2).map((e: { type: string }) => e.type), ['RETURN_APPROVED', 'RESTOCKED']);
    assert.equal((await resolve(shopA)).statusCode, 409);
    assert.deepEqual(await stockOf('p-a'), { on_hand: 4, reserved: 0 });
  });

  test('mỗi người chỉ thấy đơn của mình; danh sách toàn sàn chỉ dành cho quản trị', async () => {
    await placeOrder(1);
    assert.equal((await call(buyer, 'GET', '/me/orders')).json().orders.length, 1);
    assert.equal((await call(otherBuyer, 'GET', '/me/orders')).json().orders.length, 0);
    assert.equal((await call(buyer, 'GET', '/admin/orders')).statusCode, 403);
    assert.equal((await call(admin, 'GET', '/admin/orders')).json().orders.length, 1);
  });
});
