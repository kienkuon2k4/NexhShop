import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword } from '../src/domain/passwords.ts';
import { createUser } from '../src/data/repository.ts';
import { SHORT_SESSION_SECONDS } from '../src/data/sessions.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });
beforeEach(async () => {
  await ctx.reset();
  await createUser(ctx.db, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', passwordHash: await hashPassword('matkhau-cu') });
});

const login = (extra: object = {}) =>
  ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'buyer@test.vn', password: 'matkhau-cu', ...extra } });
const cookieOf = (res: Awaited<ReturnType<typeof login>>) => res.cookies.find(c => c.name === 'nextshop_session')!;
const redisKey = (token: string) => `sess:${createHash('sha256').update(token).digest('hex')}`;
const ttlOf = (token: string) => ctx.redis.ttl(redisKey(token));

describe('ghi nhớ đăng nhập', () => {
  test('mặc định (không gửi remember): cookie bền và phiên dài như trước', async () => {
    const res = await login();
    assert.equal(res.statusCode, 200);
    const cookie = cookieOf(res);
    assert.equal(cookie.maxAge, ctx.config.sessionTtlSeconds);
    assert.ok(await ttlOf(cookie.value) > SHORT_SESSION_SECONDS);
  });

  test('remember=false: cookie phiên trình duyệt (không Max-Age/Expires), server hết hạn sau 12 giờ', async () => {
    const res = await login({ remember: false });
    assert.equal(res.statusCode, 200);
    const cookie = cookieOf(res);
    assert.equal(cookie.maxAge, undefined);
    assert.equal(cookie.expires, undefined);
    const ttl = await ttlOf(cookie.value);
    assert.ok(ttl > 0 && ttl <= SHORT_SESSION_SECONDS, `ttl=${ttl}`);

    // Dùng phiên vẫn gia hạn theo thời hạn ngắn, không bị kéo dài thành phiên bền.
    const me = await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: sessionCookie(res) });
    assert.equal(me.statusCode, 200);
    assert.ok(await ttlOf(cookie.value) <= SHORT_SESSION_SECONDS);
    const internal = await ctx.app.inject({
      method: 'POST', url: '/internal/session-token', headers: { 'x-internal-key': ctx.config.internalApiKey },
      payload: { sessionToken: cookie.value },
    });
    assert.equal(internal.statusCode, 200);
    assert.ok(await ttlOf(cookie.value) <= SHORT_SESSION_SECONDS);
  });

  test('remember=true: như mặc định', async () => {
    assert.equal(cookieOf(await login({ remember: true })).maxAge, ctx.config.sessionTtlSeconds);
  });

  test('remember sai kiểu: 400', async () => {
    assert.equal((await login({ remember: 'yes' })).statusCode, 400);
  });

  test('phiên định dạng cũ (không có cờ persistent) vẫn dùng được và coi là phiên bền', async () => {
    const token = 'A'.repeat(43);
    await ctx.redis.set(redisKey(token), JSON.stringify({ userId: 'buyer', createdAt: new Date().toISOString() }), {
      expiration: { type: 'EX', value: 60 },
    });
    const me = await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: { nextshop_session: token } });
    assert.equal(me.statusCode, 200);
    assert.equal(await ttlOf(token), ctx.config.sessionTtlSeconds);
  });

  test('đổi mật khẩu giữ nguyên kiểu phiên của thiết bị hiện tại', async () => {
    const res = await login({ remember: false });
    const changed = await ctx.app.inject({
      method: 'POST', url: '/me/password', cookies: sessionCookie(res),
      payload: { currentPassword: 'matkhau-cu', newPassword: 'matkhau-moi-123' },
    });
    assert.equal(changed.statusCode, 200);
    const cookie = cookieOf(changed);
    assert.equal(cookie.maxAge, undefined);
    assert.ok(await ttlOf(cookie.value) <= SHORT_SESSION_SECONDS);
  });
});
