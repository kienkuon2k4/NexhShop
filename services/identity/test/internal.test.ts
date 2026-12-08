import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SHOP_APPROVED } from '@nextshop/contracts';
import { localKeySet, verifyUserToken } from '@nextshop/platform/auth';
import { withTransaction } from '@nextshop/platform/db';
import { INTERNAL_KEY_HEADER } from '@nextshop/platform/internal';
import { eventHandlers } from '../src/http/internal.ts';
import { hashPassword } from '../src/domain/passwords.ts';
import { createAddress, createUser, findUserById } from '../src/data/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });

let sessionToken: string;
beforeEach(async () => {
  await ctx.reset();
  await createUser(ctx.db, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', phone: '0988', passwordHash: await hashPassword('matkhau123') });
  const login = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'buyer@test.vn', password: 'matkhau123' } });
  sessionToken = sessionCookie(login).nextshop_session;
});

const internal = (method: 'GET' | 'POST', url: string, payload?: object, key = ctx.config.internalApiKey) =>
  ctx.app.inject({ method, url, payload, headers: key ? { [INTERNAL_KEY_HEADER]: key } : {} });

describe('token nội bộ', () => {
  test('đổi phiên lấy token; token xác minh được bằng JWKS công khai và mang thông tin người dùng', async () => {
    const res = await internal('POST', '/internal/session-token', { sessionToken });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().expiresIn, ctx.config.accessTokenTtlSeconds);
    const jwks = await ctx.app.inject({ method: 'GET', url: '/.well-known/jwks.json' });
    assert.equal(jwks.json().keys.length, 1);
    assert.equal(jwks.json().keys[0].d, undefined, 'JWKS không được lộ khóa bí mật');
    const user = await verifyUserToken(res.json().token, localKeySet(jwks.json()));
    assert.deepEqual(user, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', role: 'CUSTOMER', phone: '0988' });
  });

  test('phiên sai hoặc đã đăng xuất thì không đổi được', async () => {
    assert.equal((await internal('POST', '/internal/session-token', { sessionToken: 'x'.repeat(43) })).statusCode, 401);
    await ctx.app.inject({ method: 'POST', url: '/auth/logout', cookies: { nextshop_session: sessionToken } });
    assert.equal((await internal('POST', '/internal/session-token', { sessionToken })).statusCode, 401);
  });

  test('khóa ký giữ nguyên qua các lần khởi động (lưu trong database)', async () => {
    const other = await createTestContext();
    try {
      const a = (await ctx.app.inject({ method: 'GET', url: '/.well-known/jwks.json' })).json();
      const b = (await other.app.inject({ method: 'GET', url: '/.well-known/jwks.json' })).json();
      assert.deepEqual(a, b);
    } finally {
      await other.close();
    }
  });
});

describe('API nội bộ', () => {
  test('thiếu hoặc sai khóa nội bộ thì như không có route', async () => {
    assert.equal((await internal('POST', '/internal/users/lookup', { ids: ['buyer'] }, '')).statusCode, 404);
    assert.equal((await internal('POST', '/internal/users/lookup', { ids: ['buyer'] }, 'sai-khoa')).statusCode, 404);
  });

  test('tra người dùng theo id và địa chỉ của đúng người dùng đó', async () => {
    const { users } = (await internal('POST', '/internal/users/lookup', { ids: ['buyer', 'khong-co'] })).json();
    assert.deepEqual(users.map((u: { id: string }) => u.id), ['buyer']);

    const [address] = await createAddress(ctx.db, 'buyer', {
      receiverName: 'Người Mua', phone: '0988123456', addressLine: 'Số 1', ward: 'P', district: 'Q', city: 'Hà Nội',
      label: 'HOME', isDefault: true,
    });
    const found = await internal('GET', `/internal/users/buyer/addresses/${address.id}`);
    assert.equal(found.json().address.addressLine, 'Số 1');
    await createUser(ctx.db, { id: 'other', email: 'other@test.vn', name: 'Khác', passwordHash: 'x' });
    assert.equal((await internal('GET', `/internal/users/other/addresses/${address.id}`)).statusCode, 404);
  });
});

describe('sự kiện shop.approved', () => {
  const approved = (sellerId: string) => ({
    id: randomUUID(), type: SHOP_APPROVED, version: 1, occurredAt: new Date().toISOString(), producer: 'core',
    payload: { applicationId: 'app-1', sellerId, shopName: 'Shop Mới' },
  });
  const handle = (event: ReturnType<typeof approved>) =>
    withTransaction(ctx.db, client => eventHandlers[SHOP_APPROVED](event, client));

  test('nâng người mua lên SELLER; không hạ quyền quản trị; tài khoản không tồn tại thì báo lỗi để thử lại', async () => {
    await handle(approved('buyer'));
    assert.equal((await findUserById(ctx.db, 'buyer'))!.role, 'SELLER');
    await createUser(ctx.db, { id: 'admin', email: 'admin@test.vn', name: 'Admin', role: 'ADMIN', passwordHash: 'x' });
    await handle(approved('admin'));
    assert.equal((await findUserById(ctx.db, 'admin'))!.role, 'ADMIN');
    await assert.rejects(handle(approved('khong-co')));
  });

  test('phiên đang mở nhận vai trò mới ở lần đổi token kế tiếp', async () => {
    await handle(approved('buyer'));
    const res = await internal('POST', '/internal/session-token', { sessionToken });
    const jwks = (await ctx.app.inject({ method: 'GET', url: '/.well-known/jwks.json' })).json();
    assert.equal((await verifyUserToken(res.json().token, localKeySet(jwks)))!.role, 'SELLER');
  });
});
