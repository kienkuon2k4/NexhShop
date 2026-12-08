import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword } from '../src/domain/passwords.ts';
import { createUser } from '../src/data/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

const ORIGIN = 'https://shop.test';
const sent: { to: string[]; subject: string; text: string }[] = [];
let resendStatus = 200;
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  assert.equal(String(url), 'https://api.resend.com/emails');
  sent.push(JSON.parse(String(init?.body)));
  return new Response('{}', { status: resendStatus });
}) as typeof fetch;

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext({
    config: { publicOrigin: ORIGIN, otpEmail: { apiKey: 're_test', from: 'NextShop <otp@shop.test>' } },
    fetch: fakeFetch,
  });
});
after(async () => { await ctx.close(); });
beforeEach(async () => {
  await ctx.reset();
  sent.length = 0;
  resendStatus = 200;
  await createUser(ctx.db, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', passwordHash: await hashPassword('matkhau-cu') });
});

const post = (url: string, payload: object, cookies?: Record<string, string>) =>
  ctx.app.inject({ method: 'POST', url, payload, cookies });
const login = (password: string) => post('/auth/login', { email: 'buyer@test.vn', password });
const forgot = (email = 'buyer@test.vn') => post('/auth/password/forgot', { email });
/** Token trong link của email gửi gần nhất. */
const lastToken = () => {
  const match = sent.at(-1)?.text.match(/\/dat-lai-mat-khau#token=([A-Za-z0-9_-]{43})/);
  assert.ok(match, 'email không có link đặt lại');
  return match[1];
};

describe('quên mật khẩu', () => {
  test('email có tài khoản: gửi link một lần dùng tới đúng email; trả lời 202 chung chung', async () => {
    const res = await forgot('Buyer@Test.vn');
    assert.equal(res.statusCode, 202);
    assert.equal(res.json().status, 'sent');
    assert.equal(res.json().devResetUrl, undefined, 'có email thì không trả link trong response');
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ['buyer@test.vn']);
    assert.match(sent[0].text, new RegExp(`^${ORIGIN}/dat-lai-mat-khau#token=`, 'm'));
  });

  test('email chưa đăng ký: trả lời y hệt nhưng không gửi gì (không dò được email)', async () => {
    const known = await forgot();
    const unknown = await forgot('nobody@test.vn');
    assert.equal(unknown.statusCode, 202);
    assert.deepEqual(unknown.json(), known.json());
    assert.equal(sent.length, 1);
  });

  test('mỗi email một yêu cầu mỗi phút; email sai định dạng bị từ chối', async () => {
    assert.equal((await forgot()).statusCode, 202);
    assert.equal((await forgot()).statusCode, 429);
    assert.equal(sent.length, 1);
    assert.equal((await forgot('khong-phai-email')).statusCode, 400);
  });

  test('Resend lỗi: báo 503, không giữ token hay thời gian chờ (thử lại được ngay)', async () => {
    resendStatus = 500;
    assert.equal((await forgot()).statusCode, 503);
    resendStatus = 200;
    assert.equal((await forgot()).statusCode, 202);
    assert.equal(sent.length, 2);
  });
});

describe('đặt lại mật khẩu', () => {
  test('đặt mật khẩu mới: đăng nhập luôn, mật khẩu cũ hết dùng, mật khẩu mới dùng được', async () => {
    await forgot();
    const res = await post('/auth/password/reset', { token: lastToken(), password: 'matkhau-moi-123' });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().user.id, 'buyer');
    const cookie = sessionCookie(res).nextshop_session;
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: { nextshop_session: cookie } })).statusCode, 200);
    assert.equal((await login('matkhau-cu')).statusCode, 401);
    assert.equal((await login('matkhau-moi-123')).statusCode, 200);
  });

  test('mọi phiên cũ bị thu hồi (kẻ đã chiếm phiên bị đăng xuất)', async () => {
    const old = sessionCookie(await login('matkhau-cu')).nextshop_session;
    const me = (session: string) => ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: { nextshop_session: session } });
    assert.equal((await me(old)).statusCode, 200);
    await forgot();
    const fresh = sessionCookie(await post('/auth/password/reset', { token: lastToken(), password: 'matkhau-moi-123' })).nextshop_session;
    assert.equal((await me(old)).statusCode, 401);
    assert.equal((await me(fresh)).statusCode, 200);
    // Token nội bộ cho gateway cũng không đổi được từ phiên cũ.
    const exchange = await ctx.app.inject({
      method: 'POST', url: '/internal/session-token', payload: { sessionToken: old },
      headers: { 'x-internal-key': ctx.config.internalApiKey },
    });
    assert.equal(exchange.statusCode, 401);
  });

  test('link chỉ dùng một lần; link cũ hết hiệu lực khi có yêu cầu mới', async () => {
    await forgot();
    const first = lastToken();
    await ctx.redis.del('pwreset-cooldown:buyer@test.vn');
    await forgot();
    const second = lastToken();
    assert.equal((await post('/auth/password/reset', { token: first, password: 'matkhau-moi-123' })).statusCode, 400);
    assert.equal((await post('/auth/password/reset', { token: second, password: 'matkhau-moi-123' })).statusCode, 200);
    assert.equal((await post('/auth/password/reset', { token: second, password: 'matkhau-khac-456' })).statusCode, 400);
  });

  test('hai request dùng cùng token cùng lúc: chỉ một thành công', async () => {
    await forgot();
    const token = lastToken();
    const results = await Promise.all([1, 2, 3].map(n => post('/auth/password/reset', { token, password: `matkhau-moi-${n}00` })));
    assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 400, 400]);
  });

  test('token sai, mật khẩu quá ngắn: từ chối và không đổi mật khẩu', async () => {
    await forgot();
    assert.equal((await post('/auth/password/reset', { token: 'x'.repeat(43), password: 'matkhau-moi-123' })).statusCode, 400);
    assert.equal((await post('/auth/password/reset', { token: 'ngan', password: 'matkhau-moi-123' })).statusCode, 400);
    const short = await post('/auth/password/reset', { token: lastToken(), password: '123' });
    assert.equal(short.statusCode, 400);
    assert.equal(short.json().error.code, 'VALIDATION_ERROR');
    assert.equal((await login('matkhau-cu')).statusCode, 200);
  });

  test('đặt lại xong thì gỡ khóa đăng nhập do nhập sai nhiều lần', async () => {
    for (let i = 0; i < 5; i++) await login('sai-mat-khau');
    assert.equal((await login('matkhau-cu')).statusCode, 429);
    await forgot();
    await post('/auth/password/reset', { token: lastToken(), password: 'matkhau-moi-123' });
    assert.equal((await login('matkhau-moi-123')).statusCode, 200);
  });

  test('tài khoản Google chưa có mật khẩu đặt được mật khẩu để đăng nhập bằng email', async () => {
    await createUser(ctx.db, { id: 'google-user', email: 'g@test.vn', name: 'Google', passwordHash: '!no-password' });
    await forgot('g@test.vn');
    assert.equal((await post('/auth/password/reset', { token: lastToken(), password: 'matkhau-moi-123' })).statusCode, 200);
    assert.equal((await post('/auth/login', { email: 'g@test.vn', password: 'matkhau-moi-123' })).statusCode, 200);
  });
});

describe('chưa cấu hình email', () => {
  test('ngoài production: trả link trong response để thử trên máy', async () => {
    const local = await createTestContext({ config: { publicOrigin: ORIGIN, otpEmail: null } });
    try {
      await createUser(local.db, { id: 'buyer2', email: 'buyer2@test.vn', name: 'B', passwordHash: await hashPassword('matkhau-cu') });
      const res = await local.app.inject({ method: 'POST', url: '/auth/password/forgot', payload: { email: 'buyer2@test.vn' } });
      assert.equal(res.statusCode, 202);
      assert.match(res.json().devResetUrl, /^https:\/\/shop\.test\/dat-lai-mat-khau#token=[A-Za-z0-9_-]{43}$/);
    } finally {
      await local.close();
    }
  });

  test('production: báo chưa cấu hình (503), không lộ link', async () => {
    const prod = await createTestContext({ config: { env: 'production', publicOrigin: ORIGIN, otpEmail: null } });
    try {
      const res = await prod.app.inject({ method: 'POST', url: '/auth/password/forgot', payload: { email: 'buyer@test.vn' } });
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error.code, 'EMAIL_UNAVAILABLE');
    } finally {
      await prod.close();
    }
  });
});
