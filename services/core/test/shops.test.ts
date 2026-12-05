import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { UserRole } from '@nextshop/contracts';
import { hashPassword } from '../src/modules/identity/passwords.ts';
import { createUser } from '../src/modules/identity/repository.ts';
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
let admin: Session, buyer: Session, otherBuyer: Session, seller: Session;

async function account(id: string, role: UserRole): Promise<Session> {
  const email = `${id}@test.vn`;
  await createUser(ctx.db, { id, email, name: `Tài khoản ${id}`, role, passwordHash });
  const res = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: 'matkhau123' } });
  return { id, cookies: sessionCookie(res) };
}

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, cookies: who?.cookies });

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

  test('duyệt tạo gian hàng và cấp quyền SELLER ngay trong phiên đang mở', async () => {
    const { application: created } = (await call(buyer, 'POST', '/shop-applications', application())).json();
    assert.equal((await call(buyer, 'POST', `/admin/shop-applications/${created.id}/approve`)).statusCode, 403);
    assert.equal((await call(buyer, 'GET', '/admin/shop-applications')).statusCode, 403);

    const approved = await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`);
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.json().application.status, 'APPROVED');
    assert.equal((await call(admin, 'POST', `/admin/shop-applications/${created.id}/approve`)).statusCode, 409);

    // Cùng cookie phiên cũ: vai trò mới có hiệu lực ngay.
    assert.equal((await call(buyer, 'GET', '/auth/me')).json().user.role, 'SELLER');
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
    assert.equal((await call(buyer, 'GET', '/auth/me')).json().user.role, 'CUSTOMER');
    assert.equal((await call(buyer, 'POST', '/shop-applications', application())).statusCode, 201);
  });

  test('người bán chưa có gian hàng không đăng được sản phẩm', async () => {
    const lonely = await account('lonely', 'SELLER');
    const res = await call(lonely, 'PUT', '/catalog/products/p-x', {
      title: 'Nồi chiên', slug: 'noi', category: 'giadung', price: 100_000,
    });
    assert.equal(res.json().error.code, 'SHOP_REQUIRED');
  });
});
