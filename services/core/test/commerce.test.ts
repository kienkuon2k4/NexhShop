import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { UserRole } from '@nextshop/contracts';
import {
  FLASH_SALE_SLOTS, ORDER_CANCELLED, ORDER_RETURN_APPROVED, ORDER_SHIPPED, PRODUCT_CHANGED, STOCK_REJECTED, STOCK_RESERVED, STOCK_RESTOCKED,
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
  test('lọc theo khoảng giá, số sao, còn hàng, chính hãng; kết hợp và phân trang', async () => {
    const list = async (query: string) => {
      const res = await call(null, 'GET', `/catalog/products?${query}`);
      assert.equal(res.statusCode, 200, res.body);
      const { products, total } = res.json() as { products: { id: string }[]; total: number };
      return [products.map(p => p.id).sort().join(' '), total];
    };
    // p-a 100k, p-b 300k, p-c 200k đang flash sale còn 90k và đã hết hàng.
    assert.equal((await call(shopA, 'PUT', '/catalog/products/p-c', product({ price: 200_000, stockQuantity: 2, shopName: 'Shop A' }))).statusCode, 200);
    await ctx.db.query(`UPDATE catalog.products SET flash_sale_price = 90000, flash_sale_slot = 'x', on_hand = 2, reserved = 2 WHERE id = 'p-c'`);
    await ctx.db.query(`UPDATE shops.shops SET is_mall = true WHERE seller_id = 'shop-b'`);
    for (const [user, rating, id] of [['u1', 5, 'p-b'], ['u2', 4, 'p-b'], ['u1', 3, 'p-a']] as const) {
      await ctx.db.query(`INSERT INTO reviews.reviews (id, product_id, user_id, user_name, rating, comment, images)
        VALUES ($1, $2, $3, $3, $4, 'Tốt', '{}')`, [`r-${user}-${id}`, id, user, rating]);
    }
    assert.deepEqual(await list(''), ['p-a p-b p-c', 3]);
    // Giá đang bán là giá flash sale; hai đầu khoảng giá đều tính.
    assert.deepEqual(await list('maxPrice=100000'), ['p-a p-c', 2]);
    assert.deepEqual(await list('minPrice=100000&maxPrice=300000'), ['p-a p-b', 2]);
    assert.deepEqual(await list('minPrice=400000'), ['', 0]);
    // Chưa có đánh giá thì không khớp.
    assert.deepEqual(await list('minRating=4'), ['p-b', 1]);
    assert.deepEqual(await list('minRating=3'), ['p-a p-b', 2]);
    assert.deepEqual(await list('inStock=1'), ['p-a p-b', 2]);
    assert.deepEqual(await list('mall=1'), ['p-b', 1]);
    assert.deepEqual(await list('inStock=1&minRating=3&maxPrice=200000'), ['p-a', 1]);
    // Lọc trong danh sách id (kết quả của service search), tổng vẫn đúng khi phân trang.
    assert.deepEqual(await list('ids=p-c,p-b&inStock=1'), ['p-b', 1]);
    assert.deepEqual(await list('inStock=1&limit=1&offset=5'), ['', 2]);
    for (const bad of ['minPrice=-1', 'maxPrice=abc', 'minRating=6', 'inStock=khong']) {
      assert.equal((await call(null, 'GET', `/catalog/products?${bad}`)).statusCode, 400, bad);
    }
  });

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
    // Điểm đánh giá lấy từ đánh giá thật, không tin số người bán gửi.
    assert.equal(doc.rating, 0);
    assert.deepEqual(doc.bulletPoints, ['Bền']);

    await call(shopA, 'DELETE', '/catalog/products/p-a');
    assert.deepEqual(await changed(), ['p-a']);
    assert.deepEqual((await internal(['p-a', 'p-b'])).json().products.map((p: { id: string }) => p.id), ['p-b']);
    assert.equal((await internal()).json().products.length, 1);
  });

  test('lọc, sắp xếp và phân trang danh mục', async () => {
    for (const [id, price] of [['p-c', 50_000], ['p-d', 200_000], ['p-e', 10_000]] as const) {
      await call(shopA, 'PUT', `/catalog/products/${id}`, product({ price, slug: id, category: id === 'p-e' ? 'dientu' : 'giadung' }));
    }
    // Hai sản phẩm tạo ở beforeEach đều thuộc "giadung".
    await ctx.db.query(`UPDATE catalog.products SET is_sponsored = true WHERE id = 'p-a'`);
    const page = async (query: string) => {
      const res = await call(null, 'GET', `/catalog/products${query}`);
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      return { ids: body.products.map((p: { id: string }) => p.id) as string[], total: body.total as number };
    };
    assert.deepEqual(await page('?sort=price_asc'), { ids: ['p-e', 'p-c', 'p-a', 'p-d', 'p-b'], total: 5 });
    assert.deepEqual(await page('?sort=price_desc&limit=2'), { ids: ['p-b', 'p-d'], total: 5 });
    assert.deepEqual(await page('?sort=price_desc&limit=2&offset=4'), { ids: ['p-e'], total: 5 });
    // Trang vượt quá cuối danh sách vẫn báo đúng tổng.
    assert.deepEqual(await page('?limit=2&offset=40'), { ids: [], total: 5 });
    assert.deepEqual((await page('?sort=featured&limit=1')).ids, ['p-a']);
    assert.deepEqual((await page('?sort=newest&limit=1')).ids, ['p-e']);
    assert.deepEqual(await page('?category=dientu'), { ids: ['p-e'], total: 1 });
    assert.deepEqual(await page('?sellerId=shop-b'), { ids: ['p-b'], total: 1 });
    assert.deepEqual(await page('?sellerId=khong-co'), { ids: [], total: 0 });
    assert.deepEqual((await page('?flash=1')).ids, []);
    // Theo danh sách id: đúng thứ tự đã nêu, bỏ qua sản phẩm không còn bán.
    await call(shopA, 'DELETE', '/catalog/products/p-c');
    assert.deepEqual(await page('?ids=p-d,p-c,p-a,khong-co'), { ids: ['p-d', 'p-a'], total: 2 });
    assert.deepEqual((await page('?ids=')).ids, []);
    assert.equal((await call(null, 'GET', '/catalog/products?limit=0')).statusCode, 400);
    assert.equal((await call(null, 'GET', '/catalog/products?category=xe-may')).statusCode, 400);

    const home = (await call(null, 'GET', '/catalog/home')).json();
    assert.deepEqual(home.featured.map((p: { id: string }) => p.id)[0], 'p-a');
    assert.deepEqual(home.flashSales, []);
    assert.deepEqual(home.categories.map((c: { category: string; total: number }) => [c.category, c.total]),
      [['giadung', 3], ['thoitrang', 0], ['dientu', 1], ['phukien', 0]]);
  });

  test('tìm sản phẩm theo đường dẫn; trùng đường dẫn thì sản phẩm đăng trước giữ', async () => {
    const bySlug = (slug: string, method: 'GET' | 'HEAD' = 'GET') =>
      ctx.app.inject({ method, url: `/catalog/products/by-slug/${encodeURIComponent(slug)}` });
    await call(shopB, 'PUT', '/catalog/products/p-b', product({ price: 300_000, slug: 'noi-chien' }));
    assert.equal((await bySlug('noi-chien')).json().product.id, 'p-a');
    assert.equal((await bySlug('noi-chien', 'HEAD')).statusCode, 200);
    for (const slug of ['khong-co', "x' OR 1=1 --"]) assert.equal((await bySlug(slug)).statusCode, 404);
    await call(shopA, 'DELETE', '/catalog/products/p-a');
    assert.equal((await bySlug('noi-chien')).json().product.id, 'p-b');
    await call(shopB, 'DELETE', '/catalog/products/p-b');
    assert.equal((await bySlug('noi-chien', 'HEAD')).statusCode, 404);
  });

  test('điểm đánh giá và số đã bán là số thật, người bán không tự đặt được', async () => {
    const fake = await call(shopA, 'PUT', '/catalog/products/p-a',
      product({ rating: 5, reviewsCount: 999, soldCount: 999, soldCountMonth: 'Đã bán 99k', isMall: true, shopeeMall: true }));
    const { rating, reviewsCount, soldCount, soldCountMonth, isMall, shopeeMall } = fake.json().product;
    assert.deepEqual({ rating, reviewsCount, soldCount, soldCountMonth, isMall, shopeeMall },
      { rating: 0, reviewsCount: 0, soldCount: 0, soldCountMonth: undefined, isMall: false, shopeeMall: undefined });
    await ctx.db.query(`UPDATE shops.shops SET is_mall = true WHERE seller_id = 'shop-a'`);
    assert.equal((await call(null, 'GET', '/catalog/products?ids=p-a')).json().products[0].isMall, true);

    await ctx.db.query(`INSERT INTO reviews.reviews (id, product_id, user_id, user_name, rating, comment)
      VALUES ('r1', 'p-a', 'u1', 'A', 5, 'tốt'), ('r2', 'p-a', 'u2', 'B', 4, 'ổn'), ('r3', 'p-a', 'u3', 'C', 4, 'ổn')`);
    const checkoutId = randomUUID();
    await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2 }], { checkoutId });
    const reserved = (await call(null, 'GET', '/catalog/products?ids=p-a')).json().products[0];
    assert.equal(reserved.soldCount, 0);
    await ctx.deliver(ORDER_SHIPPED, { orderId: 'ord-a', checkoutId, sellerId: 'shop-a' });
    const [after] = (await call(null, 'GET', '/catalog/products?ids=p-a')).json().products;
    assert.deepEqual([after.rating, after.reviewsCount, after.soldCount], [4.3, 3, 2]);
    const list = await call(null, 'GET', '/catalog/products?sort=rating');
    assert.equal(list.json().products[0].id, 'p-a');
    assert.equal((await call(null, 'GET', '/catalog/products?sort=best_selling')).json().products[0].id, 'p-a');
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

  test('API nội bộ tra sản phẩm đang bán (cho service chat): sản phẩm đã xóa không trả về', async () => {
    const lookup = async (key = ctx.config.internalApiKey) => ctx.app.inject({
      method: 'POST', url: '/internal/catalog/products/lookup', payload: { ids: ['p-a', 'p-b', 'khong-co'] }, headers: { 'x-internal-key': key },
    });
    assert.equal((await lookup('sai')).statusCode, 404);
    const cards = (await lookup()).json().products as { id: string; sellerId: string; title: string }[];
    assert.deepEqual(cards.map(card => card.id).sort(), ['p-a', 'p-b']);
    assert.equal(cards.find(card => card.id === 'p-a')!.sellerId, 'shop-a');
    await ctx.db.query(`UPDATE catalog.products SET deleted_at = now() WHERE id = 'p-a'`);
    assert.deepEqual((await lookup()).json().products.map((card: { id: string }) => card.id), ['p-b']);
  });
});

describe('giữ hàng cho đơn (saga đặt hàng)', () => {
  const variantsOf = async (id: string) => Object.fromEntries((await ctx.db.query<{ label: string; on_hand: number; reserved: number }>(
    'SELECT label, on_hand, reserved FROM catalog.variant_stock WHERE product_id = $1', [id])).rows
    .map(row => [row.label, [row.on_hand, row.reserved]]));
  const sizes = { name: 'Màu', options: [{ label: 'Đen', price: 100_000 }, { label: 'Bạc', price: 150_000 }] };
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
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: sizes }));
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
    const again = await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1, variant: 'Đen' }], { voucherCode: 'GIAM40K' });
    assert.equal(again.type, STOCK_REJECTED);
    assert.match(again.payload.message, /hết lượt/);
  });

  test('phân loại: tính đúng giá, giữ hàng theo từng phân loại; chưa chọn hoặc phân loại đã bỏ thì từ chối', async () => {
    // Giá sản phẩm là giá phân loại thấp nhất, dù người bán gửi giá khác.
    const saved = await call(shopA, 'PUT', '/catalog/products/p-a', product({ price: 999_000, variants: sizes }));
    assert.equal(saved.json().product.price, 100_000);
    // Không nêu tồn kho từng phân loại: chia đều số đang có.
    assert.deepEqual(saved.json().product.variants.options.map((o: { stockQuantity: number }) => o.stockQuantity), [3, 2]);

    const [shop] = reservedShops(await ctx.reserve('buyer', [
      { productId: 'p-a', quantity: 1, variant: 'Đen' }, { productId: 'p-a', quantity: 2, variant: 'Bạc' },
    ], { expectedTotal: 100_000 + 300_000 + 30_000 }));
    assert.deepEqual(shop.lines.map(line => [line.variant, line.unitPrice, line.quantity]), [['Đen', 100_000, 1], ['Bạc', 150_000, 2]]);
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 3 });
    assert.deepEqual(await variantsOf('p-a'), { Đen: [3, 1], Bạc: [2, 2] });
    // Bạc đã hết dù Đen vẫn còn.
    const over = await ctx.reserve('buyer', [
      { productId: 'p-a', quantity: 1, variant: 'Đen' }, { productId: 'p-a', quantity: 2, variant: 'Bạc' },
    ]);
    assert.equal(over.payload.code, 'OUT_OF_STOCK');
    assert.match(over.payload.message, /\(Bạc\) đã hết hàng/);

    const missing = await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1 }]);
    assert.equal(missing.payload.code, 'VARIANT_REQUIRED');
    assert.match(missing.payload.message, /Hãy chọn phân loại/);
    const unknown = await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1, variant: 'Vàng' }]);
    assert.equal(unknown.payload.code, 'VARIANT_UNAVAILABLE');
    // Sản phẩm không còn phân loại: giỏ hàng cũ có phân loại cũng không đặt được.
    assert.equal((await ctx.reserve('buyer', [{ productId: 'p-b', quantity: 1, variant: 'Đen' }])).payload.code, 'VARIANT_UNAVAILABLE');
  });

  test('phân loại: hủy, xuất kho, trả hàng và nhập hàng đều đúng phân loại', async () => {
    const options = [{ ...sizes.options[0], stockQuantity: 4 }, { ...sizes.options[1], stockQuantity: 6 }];
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: { ...sizes, options } }));
    assert.deepEqual(await stockOf('p-a'), { on_hand: 10, reserved: 0 });
    const order = async (variant: string, quantity: number) => {
      const checkoutId = randomUUID();
      reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity, variant }], { checkoutId }));
      return { orderId: checkoutId, checkoutId, sellerId: 'shop-a' };
    };
    await ctx.deliver(ORDER_CANCELLED, { ...await order('Đen', 3), reason: 'BUYER' });
    await ctx.deliver(ORDER_SHIPPED, await order('Bạc', 2));
    assert.deepEqual(await variantsOf('p-a'), { Đen: [4, 0], Bạc: [4, 0] });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 8, reserved: 0 });

    const restock = (variant?: string) => ctx.deliver(ORDER_RETURN_APPROVED, {
      orderId: 'ord-1', returnId: 'rt-1', items: [{ productId: 'p-a', title: 'Nồi', quantity: 1, variant }],
    });
    await restock('Bạc');
    assert.deepEqual(await variantsOf('p-a'), { Đen: [4, 0], Bạc: [5, 0] });
    // Phân loại đã bỏ thì không nhập vào phân loại khác.
    assert.deepEqual((await restock('Vàng'))[0].payload.items, []);

    const adjust = (body: object) => call(shopA, 'POST', '/catalog/products/p-a/stock', body);
    assert.equal((await adjust({ delta: 1 })).json().error.code, 'VARIANT_REQUIRED');
    assert.equal((await adjust({ delta: 1, variant: 'Vàng' })).json().error.code, 'VARIANT_UNAVAILABLE');
    await order('Đen', 3);
    assert.equal((await adjust({ delta: -2, variant: 'Đen' })).json().error.code, 'STOCK_BELOW_RESERVED');
    const added = (await adjust({ delta: 5, variant: 'Đen' })).json().product;
    assert.equal(added.stockQuantity, 11);
    assert.deepEqual(added.variants.options.map((o: { stockQuantity: number }) => o.stockQuantity), [6, 5]);
  });

  test('đơn cũ không ghi phân loại: hủy hoặc trả thì hàng chia đều cho các phân loại đang bán', async () => {
    // Đơn đặt khi sản phẩm chưa có phân loại, sau đó người bán thêm phân loại.
    const order = async (quantity: number) => {
      const checkoutId = randomUUID();
      reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity }], { checkoutId }));
      return { orderId: checkoutId, checkoutId, sellerId: 'shop-a' };
    };
    const [cancelled, shipped] = [await order(3), await order(1)];
    const options = [{ ...sizes.options[0], stockQuantity: 4 }, { ...sizes.options[1], stockQuantity: 6 }];
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: { ...sizes, options } }));
    assert.deepEqual(await stockOf('p-a'), { on_hand: 14, reserved: 4 });

    await ctx.deliver(ORDER_CANCELLED, { ...cancelled, reason: 'BUYER' });
    await ctx.deliver(ORDER_SHIPPED, shipped);
    const total = async () => Object.values(await variantsOf('p-a')).reduce((sum, [onHand]) => sum + onHand, 0);
    assert.deepEqual(await stockOf('p-a'), { on_hand: 13, reserved: 0 });
    assert.equal(await total(), 13);
    assert.deepEqual(await variantsOf('p-a'), { Bạc: [8, 0], Đen: [5, 0] });

    await ctx.deliver(ORDER_RETURN_APPROVED, { orderId: 'ord-1', returnId: 'rt-1', items: [{ productId: 'p-a', title: 'Nồi', quantity: 1 }] });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 14, reserved: 0 });
    assert.equal(await total(), 14);
  });

  test('phân loại: sửa danh sách phân loại không làm lệch kho của đơn đang giữ', async () => {
    const save = (options?: object[]) => call(shopA, 'PUT', '/catalog/products/p-a',
      product(options ? { variants: { name: 'Màu', options } } : {}));
    const black = { label: 'Đen', price: 100_000, stockQuantity: 4 };
    const silver = { label: 'Bạc', price: 150_000, stockQuantity: 6 };
    const refs = [];
    await save([black, silver]);
    for (const variant of ['Đen', 'Bạc', 'Bạc']) {
      const checkoutId = randomUUID();
      reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2, variant }], { checkoutId }));
      refs.push({ orderId: checkoutId, checkoutId, sellerId: 'shop-a' });
    }
    // Lưu lại với số cũ trên màn hình: không ghi đè số đang giữ.
    await save([black, silver]);
    assert.deepEqual(await variantsOf('p-a'), { Đen: [4, 2], Bạc: [6, 4] });

    // Bỏ Bạc, thêm Vàng: chỉ còn bán Đen (2) và Vàng (7); đơn Bạc đang giữ vẫn hủy và xuất kho được.
    const changed = await save([black, { label: 'Vàng', price: 120_000, stockQuantity: 7 }]);
    assert.equal(changed.json().product.stockQuantity, 9);
    await ctx.deliver(ORDER_CANCELLED, { ...refs[1], reason: 'BUYER' });
    await ctx.deliver(ORDER_SHIPPED, refs[2]);
    const sellable = async () => { const { on_hand, reserved } = await stockOf('p-a'); return on_hand - reserved; };
    assert.equal(await sellable(), 9);
    assert.deepEqual(await variantsOf('p-a'), { Đen: [4, 2], Bạc: [4, 0], Vàng: [7, 0] });

    // Bán lại Bạc không nêu số: lấy lại số cũ; nêu số thì dùng số mới.
    assert.equal((await save([black, { label: 'Bạc', price: 150_000 }])).json().product.stockQuantity, 2 + 4);
    await save([black]);
    assert.equal((await save([black, { ...silver, stockQuantity: 1 }])).json().product.stockQuantity, 2 + 1);

    // Bỏ hết phân loại: hàng gộp về sản phẩm; đơn cũ vẫn hủy được.
    assert.equal((await save()).json().product.stockQuantity, 3);
    await ctx.deliver(ORDER_CANCELLED, { ...refs[0], reason: 'BUYER' });
    assert.deepEqual(await stockOf('p-a'), { on_hand: 5, reserved: 0 });
  });

  test('phân loại: không bán vượt khi nhiều đơn cùng lúc', async () => {
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: sizes }));
    const results = await Promise.all(['buyer', 'buyer-2', 'buyer', 'buyer-2'].map(who =>
      ctx.reserve(who, [{ productId: 'p-a', quantity: 1, variant: 'Bạc' }])));
    assert.deepEqual(results.map(r => r.type).sort(), [STOCK_REJECTED, STOCK_REJECTED, STOCK_RESERVED, STOCK_RESERVED]);
    assert.ok(results.filter(r => r.type === STOCK_REJECTED).every(r => r.payload.code === 'OUT_OF_STOCK'));
  });

  test('flash sale giảm cùng tỉ lệ cho mọi phân loại', async () => {
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: sizes }));
    const request = await call(shopA, 'POST', '/seller/flash-sales', {
      productId: 'p-a', slotName: FLASH_SALE_SLOTS[0], discountPercent: 20, quantityCommitted: 4,
    });
    assert.equal(request.statusCode, 201, request.body);
    await call(admin, 'POST', `/admin/flash-sales/${request.json().flashSale.id}/approve`);
    const [shop] = reservedShops(await ctx.reserve('buyer', [
      { productId: 'p-a', quantity: 1, variant: 'Đen' }, { productId: 'p-a', quantity: 2, variant: 'Bạc' },
    ]));
    assert.deepEqual(shop.lines.map(line => line.unitPrice), [80_000, 120_000]);
    // Suất flash sale cũng tính chung.
    assert.equal((await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2, variant: 'Đen' }])).payload.code, 'FLASH_SALE_LIMIT');
  });

  test('phân loại không hợp lệ bị từ chối khi đăng sản phẩm', async () => {
    const bad = (variants: object) => call(shopA, 'PUT', '/catalog/products/p-a', product({ variants }));
    assert.equal((await bad({ name: 'Size', options: [] })).statusCode, 400);
    assert.equal((await bad({ name: 'Size', options: [{ label: 'M', price: 1 }, { label: 'm', price: 2 }] })).statusCode, 400);
    assert.equal((await bad({ name: 'Size', options: [{ label: 'M', price: -1 }] })).statusCode, 400);
    // Bỏ phân loại khỏi sản phẩm: lưu không kèm variants.
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ variants: sizes }));
    const cleared = await call(shopA, 'PUT', '/catalog/products/p-a', product());
    assert.equal(cleared.json().product.variants, undefined);
    reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1 }]));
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

  test('giao không thành công: hàng đã xuất về lại kho đúng một lần, không tính là đã bán', async () => {
    const checkoutId = randomUUID();
    reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 2 }], { checkoutId }));
    const ref = { orderId: 'ord-a', checkoutId, sellerId: 'shop-a' };
    const sold = async () => (await ctx.db.query(`SELECT sold_count FROM catalog.products WHERE id = 'p-a'`)).rows[0].sold_count;
    await ctx.deliver(ORDER_SHIPPED, ref);
    assert.deepEqual([await stockOf('p-a'), await sold()], [{ on_hand: 3, reserved: 0 }, 2]);
    await ctx.deliver(ORDER_CANCELLED, { ...ref, reason: 'DELIVERY_FAILED' });
    await ctx.deliver(ORDER_CANCELLED, { ...ref, reason: 'DELIVERY_FAILED' });
    assert.deepEqual([await stockOf('p-a'), await sold()], [{ on_hand: 5, reserved: 0 }, 0]);
    // Sự kiện hủy đến trước sự kiện xuất kho: trả phần đang giữ, xuất kho đến sau không trừ nữa.
    const late = randomUUID();
    reservedShops(await ctx.reserve('buyer', [{ productId: 'p-a', quantity: 1 }], { checkoutId: late }));
    await ctx.deliver(ORDER_CANCELLED, { ...ref, checkoutId: late, reason: 'DELIVERY_FAILED' });
    await ctx.deliver(ORDER_SHIPPED, { ...ref, checkoutId: late });
    assert.deepEqual([await stockOf('p-a'), await sold()], [{ on_hand: 5, reserved: 0 }, 0]);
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
