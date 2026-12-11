import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { UserRole } from '@nextshop/contracts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext();
});
after(async () => { await ctx.close(); });

let admin: Session, buyer: Session, otherBuyer: Session, seller: Session;

const account = (id: string, role: UserRole): Promise<Session> => ctx.signIn(id, role);

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const application = (extra: object = {}) => ({
  shopName: 'Thời Trang Hub', description: 'Chuyên áo thun unisex chất lượng cao.', category: 'thoitrang',
  phone: '0988 777 666', taxOrId: '0109988776', address: 'Số 25 Phố Huế, Hà Nội', openTime: '08:30', closeTime: '21:30',
  ...extra,
});

beforeEach(async () => {
  await ctx.reset();
  admin = await account('admin', 'ADMIN');
  buyer = await account('buyer', 'CUSTOMER');
  otherBuyer = await account('buyer-2', 'CUSTOMER');
  seller = await account('seller', 'SELLER');
  await createShop(ctx.db, { sellerId: 'seller', shopName: 'Gia Dụng Việt', category: 'giadung' });
});

describe('hồ sơ mở shop', () => {
  test('kiểm tra dữ liệu, chặn hồ sơ trùng và tên shop đã dùng', async () => {
    const bad = await call(buyer, 'POST', '/shop-applications', application({ phone: '123', taxOrId: 'abc' }));
    assert.equal(bad.statusCode, 400);
    assert.equal((await call(buyer, 'POST', '/shop-applications', application({ shopName: '<b>' }))).statusCode, 400);
    assert.equal((await call(null, 'POST', '/shop-applications', application())).statusCode, 401);

    const created = await call(buyer, 'POST', '/shop-applications', application());
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().application.phone, '0988777666');
    assert.equal(created.json().application.status, 'PENDING');

    assert.equal((await call(buyer, 'POST', '/shop-applications', application({ shopName: 'Tên Khác' }))).json().error.code,
      'APPLICATION_PENDING');
    assert.equal((await call(otherBuyer, 'POST', '/shop-applications', application({ shopName: 'thời trang hub' }))).json().error.code,
      'SHOP_NAME_TAKEN');
    assert.equal((await call(otherBuyer, 'POST', '/shop-applications', application({ shopName: 'GIA DỤNG VIỆT' }))).json().error.code,
      'SHOP_NAME_TAKEN');
    assert.equal((await call(seller, 'POST', '/shop-applications', application({ shopName: 'Shop Mới' }))).json().error.code,
      'ALREADY_SELLER');

    const mine = (await call(buyer, 'GET', '/me/shop-applications')).json().applications;
    assert.equal(mine.length, 1);
    assert.equal((await call(otherBuyer, 'GET', '/me/shop-applications')).json().applications.length, 0);
  });

  test('duyệt tạo gian hàng và ghi sự kiện shop.approved vào outbox để identity cấp quyền SELLER', async () => {
    const { application: created } = (await call(buyer, 'POST', '/shop-applications', application())).json();
    assert.equal((await call(buyer, 'POST', `/admin/shop-applications/${created.id}/approve`)).statusCode, 403);
    assert.equal((await call(buyer, 'GET', '/admin/shop-applications')).statusCode, 403);

    const approved = await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`);
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.json().application.status, 'APPROVED');
    assert.equal((await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`)).statusCode, 409);

    // Sự kiện nằm trong outbox, ghi cùng transaction với gian hàng; relay sẽ đẩy lên RabbitMQ.
    const { rows: events } = await ctx.db.query(`SELECT type, envelope FROM messaging.outbox`);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'shop.approved');
    assert.deepEqual(events[0].envelope.payload, { applicationId: created.id, sellerId: 'buyer', shopName: 'Thời Trang Hub' });
    assert.equal(events[0].envelope.producer, 'core');

    // Identity xử lý sự kiện xong thì token kế tiếp của người này mang vai trò SELLER.
    buyer = await ctx.signIn('buyer', 'SELLER');
    const shop = (await call(buyer, 'GET', '/me/shop')).json().shop;
    assert.equal(shop.shopName, 'Thời Trang Hub');
    assert.equal(shop.pickupAddress, 'Số 25 Phố Huế, Hà Nội');

    // Đăng được sản phẩm; tên shop lấy từ gian hàng chứ không theo client.
    const product = await call(buyer, 'PUT', '/catalog/products/p-new', {
      title: 'Áo thun', slug: 'ao-thun', category: 'thoitrang', price: 150_000, stockQuantity: 3, shopName: 'Giả Mạo',
    });
    assert.equal(product.statusCode, 200, product.body);
    assert.equal(product.json().product.shopName, 'Thời Trang Hub');

    const shops = (await call(admin, 'GET', '/admin/shops')).json().shops;
    assert.deepEqual(shops.map((s: { shopName: string }) => s.shopName).sort(), ['Gia Dụng Việt', 'Thời Trang Hub']);
    assert.equal(shops.find((s: { sellerId: string }) => s.sellerId === 'buyer').owner.email, 'buyer@test.vn');
  });

  test('từ chối giữ vai trò người mua và cho nộp lại', async () => {
    const { application: created } = (await call(buyer, 'POST', '/shop-applications', application())).json();
    const rejected = await call(admin, 'POST', `/admin/shop-applications/${created.id}/reject`, { reason: 'Thiếu giấy tờ' });
    assert.equal(rejected.json().application.status, 'REJECTED');
    assert.equal(rejected.json().application.rejectReason, 'Thiếu giấy tờ');
    assert.equal((await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`)).statusCode, 409);
    const { rowCount } = await ctx.db.query(`SELECT 1 FROM messaging.outbox`);
    assert.equal(rowCount, 0, 'từ chối không phát sự kiện cấp quyền');
    assert.equal((await call(buyer, 'POST', '/shop-applications', application())).statusCode, 201);
  });

  test('identity không trả lời thì không duyệt được và không đổi gì', async () => {
    const { application: created } = (await call(buyer, 'POST', '/shop-applications', application())).json();
    ctx.users.down = true;
    const res = await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`);
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'SERVICE_UNAVAILABLE');
    ctx.users.down = false;
    const { rows } = await ctx.db.query(`SELECT status FROM shops.applications WHERE id = $1`, [created.id]);
    assert.equal(rows[0].status, 'PENDING');
    assert.equal((await ctx.db.query(`SELECT 1 FROM messaging.outbox`)).rowCount, 0);
  });

  test('người bán chưa có gian hàng không đăng được sản phẩm', async () => {
    const lonely = await account('lonely', 'SELLER');
    const res = await call(lonely, 'PUT', '/catalog/products/p-x', {
      title: 'Nồi chiên', slug: 'noi', category: 'giadung', price: 100_000,
    });
    assert.equal(res.json().error.code, 'SHOP_REQUIRED');
  });
});

describe('trang gian hàng', () => {
  const profile = { description: 'Đồ gia dụng chính hãng, bảo hành 12 tháng.', openTime: '09:00', closeTime: '21:00' };
  const addProduct = (id: string, extra: object = {}) => call(seller, 'PUT', `/catalog/products/${id}`, {
    title: `Sản phẩm ${id}`, slug: id, category: 'giadung', price: 100_000, stockQuantity: 5, ...extra,
  });

  test('ai cũng xem được, không lộ số điện thoại và địa chỉ kho; số liệu chỉ tính sản phẩm đang bán', async () => {
    for (const id of ['p-1', 'p-2', 'p-3']) assert.equal((await addProduct(id)).statusCode, 200);
    await ctx.db.query(`UPDATE catalog.products SET sold_count = 4`);
    await ctx.db.query(`
      INSERT INTO reviews.reviews (id, product_id, user_id, user_name, rating, comment) VALUES
      ('r1', 'p-1', 'u1', 'A', 5, 'Tốt'), ('r2', 'p-1', 'u2', 'B', 4, 'Được'), ('r3', 'p-2', 'u1', 'A', 4, 'Được'), ('r4', 'p-3', 'u1', 'A', 1, 'Tệ')`);
    await ctx.app.inject({ method: 'DELETE', url: '/catalog/products/p-3', headers: seller.headers });
    const res = await call(null, 'GET', '/shops/seller');
    assert.equal(res.statusCode, 200);
    const { joinedAt, ...shop } = res.json().shop;
    assert.ok(joinedAt);
    assert.deepEqual(shop, {
      sellerId: 'seller', shopName: 'Gia Dụng Việt', description: null, category: 'giadung', openTime: '08:00', closeTime: '22:00',
      isMall: false, productCount: 2, soldCount: 8, reviewsCount: 3, rating: 4.3,
    });
  });

  test('gian hàng chưa có sản phẩm, gian hàng không tồn tại', async () => {
    const { shop } = (await call(null, 'GET', '/shops/seller')).json();
    assert.deepEqual([shop.productCount, shop.soldCount, shop.reviewsCount, shop.rating], [0, 0, 0, null]);
    assert.equal((await call(null, 'GET', '/shops/khong-co')).statusCode, 404);
  });

  test('người bán sửa giới thiệu và giờ mở cửa của shop mình', async () => {
    assert.equal((await call(null, 'PUT', '/me/shop', profile)).statusCode, 401);
    assert.equal((await call(buyer, 'PUT', '/me/shop', profile)).statusCode, 403);
    assert.equal((await call(seller, 'PUT', '/me/shop', profile)).statusCode, 200);
    const { shop } = (await call(null, 'GET', '/shops/seller')).json();
    assert.deepEqual({ description: shop.description, openTime: shop.openTime, closeTime: shop.closeTime }, profile);
    for (const wrong of [{ description: 'ngắn' }, { description: 'Mô tả có <script>alert(1)</script>' }, { closeTime: '09:00' }, { openTime: '25:00' }]) {
      assert.equal((await call(seller, 'PUT', '/me/shop', { ...profile, ...wrong })).statusCode, 400, JSON.stringify(wrong));
    }
    assert.equal((await call(seller, 'PUT', '/me/shop', { ...profile, description: 'Chuyên bán hàng giả giá rẻ.' })).statusCode, 422);
    assert.equal((await call(null, 'GET', '/shops/seller')).json().shop.description, profile.description);
  });
});
