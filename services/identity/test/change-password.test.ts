import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword } from '../src/domain/passwords.ts';
import { createUser, NO_PASSWORD } from '../src/data/repository.ts';
import { SessionStore } from '../src/data/sessions.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });
beforeEach(async () => {
  await ctx.reset();
  await createUser(ctx.db, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', passwordHash: await hashPassword('matkhau-cu') });
});

type Cookies = Record<string, string>;
const login = async (password = 'matkhau-cu', email = 'buyer@test.vn') =>
  ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
const change = (cookies: Cookies | undefined, payload: object) =>
  ctx.app.inject({ method: 'POST', url: '/me/password', payload, cookies });
const me = (cookies: Cookies) => ctx.app.inject({ method: 'GET', url: '/auth/me', cookies });

describe('đổi mật khẩu khi đang đăng nhập', () => {
  test('đúng mật khẩu hiện tại: đổi được, mật khẩu cũ hết dùng, thiết bị hiện tại vẫn đăng nhập', async () => {
    const session = sessionCookie(await login());
    const res = await change(session, { currentPassword: 'matkhau-cu', newPassword: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.id, 'buyer');
    assert.equal(res.json().user.passwordHash, undefined, 'không lộ hash');

    const fresh = sessionCookie(res);
    assert.notEqual(fresh.nextshop_session, session.nextshop_session, 'cấp phiên mới');
    assert.equal((await me(fresh)).statusCode, 200);
    assert.equal((await login('matkhau-cu')).statusCode, 401);
    assert.equal((await login('matkhau-moi-123')).statusCode, 200);
  });

  test('thu hồi phiên trên các thiết bị khác', async () => {
    const other = sessionCookie(await login());
    const current = sessionCookie(await login());
    const res = await change(current, { currentPassword: 'matkhau-cu', newPassword: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 200);
    assert.equal((await me(other)).statusCode, 401, 'phiên thiết bị khác bị đăng xuất');
    assert.equal((await me(current)).statusCode, 401, 'cookie phiên cũ của chính thiết bị này cũng hết hiệu lực');
    assert.equal((await me(sessionCookie(res))).statusCode, 200);
  });

  test('chưa đăng nhập: 401', async () => {
    const res = await change(undefined, { currentPassword: 'matkhau-cu', newPassword: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 401);
  });

  test('sai mật khẩu hiện tại: 400, mật khẩu không đổi', async () => {
    const session = sessionCookie(await login());
    const res = await change(session, { currentPassword: 'sai-roi', newPassword: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'WRONG_PASSWORD');
    assert.equal((await login('matkhau-cu')).statusCode, 200);
  });

  test('sai mật khẩu hiện tại nhiều lần: bị khóa 429 (chống dò mật khẩu bằng phiên bị chiếm)', async () => {
    const session = sessionCookie(await login());
    for (let i = 0; i < 5; i++) {
      assert.equal((await change(session, { currentPassword: `sai-${i}`, newPassword: 'matkhau-moi-123' })).statusCode, 400);
    }
    const blocked = await change(session, { currentPassword: 'matkhau-cu', newPassword: 'matkhau-moi-123' });
    assert.equal(blocked.statusCode, 429);
    assert.equal((await login('matkhau-cu')).statusCode, 429, 'cùng bộ đếm với đăng nhập');
  });

  test('kiểm tra đầu vào: mật khẩu mới ngắn, trùng mật khẩu cũ, thiếu mật khẩu hiện tại', async () => {
    const session = sessionCookie(await login());
    const cases = [
      { currentPassword: 'matkhau-cu', newPassword: 'ngan' },
      { currentPassword: 'matkhau-cu', newPassword: 'matkhau-cu' },
      { currentPassword: '', newPassword: 'matkhau-moi-123' },
      { newPassword: 'matkhau-moi-123' },
    ];
    for (const payload of cases) {
      const res = await change(session, payload);
      assert.equal(res.statusCode, 400, JSON.stringify(payload));
    }
    assert.equal((await login('matkhau-cu')).statusCode, 200, 'mật khẩu vẫn như cũ');
  });

  test('tài khoản Google chưa có mật khẩu: 409 hướng dẫn dùng quên mật khẩu', async () => {
    await createUser(ctx.db, { id: 'google-user', email: 'g@test.vn', name: 'Google', passwordHash: NO_PASSWORD });
    // Đăng nhập Google cần OAuth + OTP: tạo phiên trực tiếp cho test.
    const token = await new SessionStore(ctx.redis, ctx.config.sessionTtlSeconds).create('google-user');
    const res = await change({ nextshop_session: token }, { currentPassword: 'gi-cung-duoc', newPassword: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'PASSWORD_NOT_SET');
  });
});
