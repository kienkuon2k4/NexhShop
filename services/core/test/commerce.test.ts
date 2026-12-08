import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { UserRole } from '@nextshop/contracts';
import {
  ORDER_CANCELLED, ORDER_RETURN_APPROVED, ORDER_SHIPPED, PRODUCT_CHANGED, STOCK_REJECTED, STOCK_RESERVED, STOCK_RESTOCKED,
} from '@nextshop/contracts';
import { upsertVoucher } from '../src/modules/promotions/repository.ts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext();
});
after(async () => { await ctx.close(); });

let admin: Session, shopA: Session, shopB: Session, buyer: Session;

const account = (id: string, role: UserRole): Promise<Session> => ctx.signIn(id, role);

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const product = (extra: object = {}) => ({
  title: 'Nồi chiên thử nghiệm', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 5,
  image: 'https://example.com/a.jpg', bulletPoints: ['Bền'], ...extra,
});

const stockOf = async (id: string) => {
  const { rows } = await ctx.db.query<{ on_hand: number; reserved: number }>(
    'SELECT on_hand, reserved FROM catalog.products WHERE id = $1', [id]);
  return rows[0];
};

beforeEach(async () => {
  await ctx.reset();
  admin = await account('admin', 'ADMIN');
  shopA = await account('shop-a', 'SELLER');
  shopB = await account('shop-b', 'SELLER');
  buyer = await account('buyer', 'CUSTOMER');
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
    // Ảnh phải là URL (tải qua service media), không nhận ảnh nhúng.
    const embedded = await call(shopA, 'PUT', '/catalog/products/p-a', product({ gallery: ['data:image/png;base64,AAAA'] }));
    assert.equal(embedded.statusCode, 400);
    const uploaded = await call(shopA, 'PUT', '/catalog/products/p-a',
      product({ image: '/api/v1/media/files/0b6c2d8e-7f40-4c4a-9d55-2f6a3c1e7842/display.webp' }));
    assert.equal(uploaded.statusCode, 200);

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

  test('tìm kiếm: sửa/xóa sản phẩm phát product.changed; API nội bộ trả dữ liệu tìm kiếm mới nhất', async () => {
    const changed = async () => {
      const { rows } = await ctx.db.query<{ envelope: { type: string; payload: { productIds: string[] } } }>(
        `DELETE FROM messaging.outbox RETURNING envelope`);
      return rows.filter(row => row.envelope.type === PRODUCT_CHANGED).flatMap(row => row.envelope.payload.productIds);
    };
    assert.deepEqual((await changed()).sort(), ['p-a', 'p-b']);
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ title: 'Nồi chiên mới', brand: 'Philips', rating: 4.5 }));
    assert.deepEqual(await changed(), ['p-a']);
    // Tồn kho không nằm trong index: nhập kho không phát sự kiện.
    await call(shopA, 'POST', '/catalog/products/p-a/stock', { delta: 3 });
    assert.deepEqual(await changed(), []);

    const internal = (ids?: string[], key = ctx.config.internalApiKey) => ctx.app.inject({
      method: 'POST', url: '/internal/catalog/search-documents', payload: ids ? { ids } : {},
      headers: { 'x-internal-key': key },
    });
    assert.equal((await internal(undefined, 'sai')).statusCode, 404);
    const [doc] = (await internal(['p-a'])).json().products;
    assert.equal(doc.title, 'Nồi chiên mới');
    assert.equal(doc.brand, 'Philips');
    assert.equal(doc.category, 'giadung');
    assert.equal(doc.shopName, 'Shop A');
    assert.equal(doc.rating, 4.5);
    assert.deepEqual(doc.bulletPoints, ['Bền']);

    await call(shopA, 'DELETE', '/catalog/products/p-a');
    assert.deepEqual(await changed(), ['p-a']);
    assert.deepEqual((await internal(['p-a', 'p-b'])).json().products.map((p: { id: string }) => p.id), ['p-b']);
    assert.equal((await internal()).json().products.length, 1);
  });

  test('API nội bộ tra tên shop theo id người bán (cho service chat)', async () => {
    const lookup = (sellerIds: string[], key = ctx.config.internalApiKey) => ctx.app.inject({
      method: 'POST', url: '/internal/shops/lookup', payload: { sellerIds }, headers: { 'x-internal-key': key },
    });
    assert.equal((await lookup(['shop-a'], 'sai')).statusCode, 404);
    assert.deepEqual((await lookup(['shop-b', 'shop-a', 'nobody'])).json().shops
      .sort((x: { sellerId: string }, y: { sellerId: string }) => x.sellerId.localeCompare(y.sellerId)),
    [{ sellerId: 'shop-a', shopName: 'Shop A' }, { sellerId: 'shop-b', shopName: 'Shop B' }]);
    assert.deepEqual((await lookup([])).json(), { shops: [] });
  });
});

describe('giữ hàng cho đơn (saga đặt hàng)', () => {
  const reservedShops = (reply: Awaited<ReturnType<TestContext['reserve']>>) => {
    assert.equal(reply.type, STOCK_RESERVED, JSON.stringify(reply.payload));
    return reply.payload.shops;
  };
  const voucher = (code: string, usageLimit: number) => upsertVoucher(ctx.db, {
    code, title: 'Giảm 40k', sellerId: null, shopName: null, discountType: 'FIXED', discountValue: 40_000,
    minOrderValue: 0, maxDiscountAmount: null, freeshipMaxAmount: null, usageLimit,
    startsAt: '2020-01-01T00:00:00Z', endsAt: '2100-01-01T00:00:00Z',
  });
  const usedCount = async (code: string) =>
    (await ctx.db.query<{ used_count: number }>('SELECT used_count FROM promotions.vouchers WHERE code = $1', [code])).rows[0].used_count;

  test('giá lấy từ danh mục, tách theo shop, giữ hàng và áp voucher', async () => {
    await voucher('GIAM40K', 1);
    const shops = reservedShops(await ctx.reserve('buyer', [
      { productId: 'p-a', quantity: 2, variant: 'Đen' },
      { productId: 'p-b', quantity: 1 },
    ], { voucherCode: 'giam40k', expectedTotal: 500_000 - 40_000 + 60_000 }));
    assert.equal(shops.length, 2);
    const a = shops.find(shop => shop.sellerId === 'shop-a')!;
    assert.equal(a.subtotal, 200_000);
    assert.equal(a.discount, 16_000);
    assert.equal(a.total, 200_000 - 16_000 + 30_000);
    assert.equal(a.shopName, 'Shop A');
    assert.equal(a.voucherCode, 'GIAM40K');
    assert.deepEqual(a.lines.map(line => [line.productId, line.unitPrice, line.quantity, line.variant]), [['p-a', 100_000, 2, 'Đen']]);
    assert.equal(a.lines[0].product.image, 'https://example.com/a.jpg');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 2 });

    // Voucher chỉ còn 1 lượt và đã dùng.
    const again = await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1 }], { voucherCode: 'GIAM40K' });
    assert.equal(again.type, STOCK_REJECTED);
    assert.match(again.payload.message, /hết lượt/);
  });

  test('lưu sản phẩm với số tồn cũ trên màn hình không ghi đè hàng đã giữ cho đơn', async () => {
    reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2 }]));
    const saved = await call(shopA, 'PUT', '/catalog/products/p-a', product({ stockQuantity: 5, title: 'Tên mới' }));
    assert.equal(saved.json().product.title, 'Tên mới');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 2 });
  });

  test('từ chối thì hoàn tác hết: không giữ hàng, không trừ voucher', async () => {
    await voucher('GIAM40K', 5);
    const res = await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1 }], { voucherCode: 'GIAM40K', expectedTotal: 1 });
    assert.equal(res.type, STOCK_REJECTED);
    assert.equal(res.payload.code, 'PRICE_CHANGED');
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });
    assert.equal(await usedCount('GIAM40K'), 0);
    assert.equal((await ctx.db.query('SELECT 1 FROM catalog.reservations')).rowCount, 0);
  });

  test('không bán vượt tồn kho khi nhiều đơn đến cùng lúc', async () => {
    const results = await Promise.all(['buyer', 'buyer-2', 'buyer', 'buyer-2'].map(who =>
      ctx.reserve(who, [{ productId: 'p-a', quantity: 2 }])));
    assert.deepEqual(results.map(r => r.type).sort(), [STOCK_REJECTED, STOCK_REJECTED, STOCK_RESERVED, STOCK_RESERVED]);
    assert.ok(results.filter(r => r.type === STOCK_REJECTED).every(r => r.payload.code === 'OUT_OF_STOCK'));
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 4 });
  });

  test('từ chối sản phẩm của chính mình và sản phẩm không còn bán', async () => {
    assert.equal((await ctx.reserve('shop-a', [{ productId: 'p-a', quantity: 1 }])).payload.code, 'OWN_PRODUCT');
    assert.equal((await ctx.reserve('buyer', [{ productId: 'khong-co', quantity: 1 }])).payload.code, 'PRODUCT_UNAVAILABLE');
  });

  test('hủy đơn trả lại hàng đúng một lần; xuất kho trừ hàng; sự kiện trễ sau đó không làm gì', async () => {
    const checkoutId = randomUUID();
    reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2 }, { productId: 'p-b', quantity: 1 }], { checkoutId }));
    const refA = { orderId: 'ord-a', checkoutId, sellerId: 'shop-a' };
    const refB = { orderId: 'ord-b', checkoutId, sellerId: 'shop-b' };

    await ctx.deliver(ORDER_CANCELLED, { ...refA, reason: 'BUYER' });
    await ctx.deliver(ORDER_CANCELLED, { ...refA, reason: 'BUYER' });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });
    // Đơn của shop khác trong cùng lần đặt không bị ảnh hưởng.
    assert.deepEqual(await stockOf('p-b'), { on_hand: 5, reserved: 1 });

    await ctx.deliver(ORDER_SHIPPED, refB);
    assert.deepEqual(await stockOf('p-b'), { on_hand: 4, reserved: 0 });
    await ctx.deliver(ORDER_CANCELLED, { ...refB, reason: 'SELLER' });
    await ctx.deliver(ORDER_SHIPPED, refA);
    assert.deepEqual(await stockOf('p-b'), { on_hand: 4, reserved: 0 });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });
  });

  test('trả hàng được duyệt thì nhập lại kho; sản phẩm đã xóa thì bỏ qua', async () => {
    const restock = await ctx.deliver(ORDER_RETURN_APPROVED, {
      orderId: 'ord-1', returnId: 'rt-1',
      items: [{ productId: 'p-a', title: 'Nồi', quantity: 2 }, { productId: 'p-b', title: 'Áo', quantity: 1 }],
    });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 7, reserved: 0 });
    assert.deepEqual(restock, [{ type: STOCK_RESTOCKED, payload: {
      orderId: 'ord-1', returnId: 'rt-1',
      items: [{ productId: 'p-a', title: 'Nồi', quantity: 2 }, { productId: 'p-b', title: 'Áo', quantity: 1 }],
    } }]);

    assert.equal((await call(shopB, 'DELETE', '/catalog/products/p-b')).statusCode, 204);
    const partial = await ctx.deliver(ORDER_RETURN_APPROVED, {
      orderId: 'ord-2', returnId: 'rt-2', items: [{ productId: 'p-b', title: 'Áo', quantity: 1 }],
    });
    assert.deepEqual(partial[0].payload.items, []);
  });

  test('phí sàn chốt lúc giữ hàng', async () => {
    assert.equal((await ctx.reserve('buyer', [{ productId: 'p-b', quantity: 1 }])).payload.commissionRate, 8);
    assert.equal((await call(admin, 'PUT', '/admin/finance/commission', { rate: 10.5 })).json().rate, 10.5);
    assert.equal((await ctx.reserve('buyer', [{ productId: 'p-b', quantity: 1 }])).payload.commissionRate, 10.5);
  });
});
