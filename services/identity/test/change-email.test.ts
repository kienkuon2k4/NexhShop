import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword } from '../src/domain/passwords.ts';
import { createUser, findOrCreateGoogleUser, NO_PASSWORD } from '../src/data/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

const ORIGIN = 'https://shop.test';
const sent: { to: string[]; subject: string; text: string }[] = [];
let resendStatus = 200;
const fakeFetch = (async (_url: string | URL, init?: RequestInit) => {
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
  await createUser(ctx.db, { id: 'buyer', email: 'cu@test.vn', name: 'Người Mua', passwordHash: await hashPassword('matkhau-cu') });
});

type Cookies = Record<string, string>;
const post = (url: string, payload: object, cookies?: Cookies) => ctx.app.inject({ method: 'POST', url, payload, cookies });
const login = (email: string, password = 'matkhau-cu') => post('/auth/login', { email, password });
const signIn = async (email = 'cu@test.vn') => sessionCookie(await login(email));
const change = (cookies: Cookies | undefined, newEmail = 'moi@test.vn', currentPassword = 'matkhau-cu') =>
  post('/me/email', { newEmail, currentPassword }, cookies);
const confirm = (token: string) => post('/auth/email/confirm', { token });
const emailOf = async (cookies: Cookies) =>
  (await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies })).json().user?.email;
const tokenIn = (page: string) => {
  const match = sent.map(mail => mail.text.match(new RegExp(`/${page}#token=([A-Za-z0-9_-]{43})`))?.[1]).filter(Boolean).at(-1);
  assert.ok(match, `không có email chứa link ${page}`);
  return match;
};
const lastToken = () => tokenIn('xac-nhan-email');
const skipCooldown = () => ctx.redis.del('emailchange-cooldown:buyer');

describe('đổi email đăng nhập', () => {
  test('chỉ đổi sau khi bấm link gửi tới email mới; email cũ hết đăng nhập được và nhận thông báo', async () => {
    const session = await signIn();
    const res = await change(session, '  Moi@Test.vn ');
    assert.equal(res.statusCode, 202, res.body);
    assert.equal(res.json().devConfirmUrl, undefined, 'có email thì không trả link trong response');
    assert.deepEqual(sent.map(mail => mail.to), [['moi@test.vn']]);
    assert.match(sent[0].text, new RegExp(`^${ORIGIN}/xac-nhan-email#token=`, 'm'));
    assert.equal(await emailOf(session), 'cu@test.vn');

    // Link mở trên thiết bị khác (không đăng nhập) vẫn xác nhận được.
    const confirmed = await confirm(lastToken());
    assert.equal(confirmed.statusCode, 200, confirmed.body);
    assert.deepEqual(confirmed.json(), { email: 'moi@test.vn' });
    assert.equal(await emailOf(session), 'moi@test.vn', 'phiên đang mở vẫn dùng được, với email mới');
    assert.equal((await login('cu@test.vn')).statusCode, 401);
    assert.equal((await login('moi@test.vn')).statusCode, 200);
    assert.deepEqual(sent.at(-1)!.to, ['cu@test.vn']);
    assert.match(sent.at(-1)!.text, /moi@test\.vn/);
  });

  test('chưa đăng nhập, sai mật khẩu, email sai định dạng hoặc trùng email hiện tại: từ chối', async () => {
    assert.equal((await change(undefined)).statusCode, 401);
    const session = await signIn();
    const wrong = await change(session, 'moi@test.vn', 'sai-roi');
    assert.equal(wrong.json().error.code, 'WRONG_PASSWORD');
    assert.equal((await change(session, 'khong-phai-email')).statusCode, 400);
    assert.equal((await change(session, 'CU@test.vn')).json().error.code, 'EMAIL_UNCHANGED');
    assert.equal(sent.length, 0);
  });

  test('dò mật khẩu qua form đổi email cũng bị khóa như đăng nhập sai', async () => {
    const session = await signIn();
    for (let i = 0; i < 5; i++) await change(session, 'moi@test.vn', 'sai-roi');
    assert.equal((await change(session)).statusCode, 429);
    assert.equal((await login('cu@test.vn')).statusCode, 429);
  });

  test('email của tài khoản khác: từ chối, kể cả khi bị đăng ký trong lúc chờ xác nhận', async () => {
    await createUser(ctx.db, { id: 'khac', email: 'co-chu@test.vn', name: 'Người khác', passwordHash: NO_PASSWORD });
    const session = await signIn();
    assert.equal((await change(session, 'co-chu@test.vn')).json().error.code, 'EMAIL_TAKEN');

    await change(session, 'moi@test.vn');
    await createUser(ctx.db, { id: 'nhanh-tay', email: 'moi@test.vn', name: 'Nhanh tay', passwordHash: NO_PASSWORD });
    assert.equal((await confirm(lastToken())).json().error.code, 'EMAIL_TAKEN');
    assert.equal(await emailOf(session), 'cu@test.vn');
    assert.equal((await login('cu@test.vn')).statusCode, 200);
  });

  test('link dùng một lần; yêu cầu mới làm link cũ hết hiệu lực; link yêu cầu từ trước không ghi đè email đã đổi', async () => {
    const session = await signIn();
    await change(session, 'mot@test.vn');
    const first = lastToken();
    assert.equal((await change(session, 'hai@test.vn')).statusCode, 429, 'mỗi phút một yêu cầu');
    await skipCooldown();
    await change(session, 'hai@test.vn');
    const second = lastToken();
    assert.equal((await confirm(first)).statusCode, 400);
    assert.equal((await confirm(second)).statusCode, 200);
    assert.equal((await confirm(second)).statusCode, 400);
    assert.equal((await confirm('x'.repeat(43))).statusCode, 400);
    assert.equal((await confirm('ngan')).statusCode, 400);
    assert.equal(await emailOf(session), 'hai@test.vn');
  });

  test('link đặt lại mật khẩu đã gửi tới email cũ hết hiệu lực sau khi đổi email', async () => {
    const session = await signIn();
    await post('/auth/password/forgot', { email: 'cu@test.vn' });
    const reset = tokenIn('dat-lai-mat-khau');
    await change(session);
    await confirm(lastToken());
    assert.equal((await post('/auth/password/reset', { token: reset, password: 'ke-chiem-mail-cu' })).statusCode, 400);
    assert.equal((await login('moi@test.vn')).statusCode, 200);
  });

  test('tài khoản Google chưa có mật khẩu: hướng dẫn tạo mật khẩu trước', async () => {
    await findOrCreateGoogleUser(ctx.db, { subject: 'g-1', email: 'g@test.vn', name: 'Google' });
    await post('/auth/password/forgot', { email: 'g@test.vn' });
    const session = sessionCookie(await post('/auth/password/reset', { token: tokenIn('dat-lai-mat-khau'), password: 'matkhau-moi-123' }));
    // Có mật khẩu rồi thì đổi được; liên kết Google giữ nguyên.
    assert.equal((await change(session, 'g-moi@test.vn', 'matkhau-moi-123')).statusCode, 202);
    await confirm(lastToken());
    const linked = await findOrCreateGoogleUser(ctx.db, { subject: 'g-1', email: 'g@test.vn', name: 'Google' });
    assert.equal(linked.email, 'g-moi@test.vn');

    await ctx.db.query(`UPDATE identity.users SET password_hash = $1 WHERE id = $2`, [NO_PASSWORD, linked.id]);
    const blocked = await change(session, 'x@test.vn', 'matkhau-moi-123');
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error.code, 'PASSWORD_NOT_SET');
  });

  test('không gửi được email: báo 503, thử lại được ngay', async () => {
    const session = await signIn();
    resendStatus = 500;
    assert.equal((await change(session)).statusCode, 503);
    resendStatus = 200;
    assert.equal((await change(session)).statusCode, 202);
    // Không gửi được thông báo tới email cũ cũng không chặn việc đổi email.
    resendStatus = 500;
    assert.equal((await confirm(lastToken())).statusCode, 200);
  });
});

describe('đổi email khi chưa cấu hình gửi mail', () => {
  test('ngoài production trả link trong response; production báo chưa cấu hình', async () => {
    const session = await signIn();
    const local = await createTestContext({ config: { publicOrigin: ORIGIN, otpEmail: null } });
    try {
      const res = await local.app.inject({
        method: 'POST', url: '/me/email', payload: { newEmail: 'moi@test.vn', currentPassword: 'matkhau-cu' }, cookies: session,
      });
      assert.equal(res.statusCode, 202);
      assert.match(res.json().devConfirmUrl, /^https:\/\/shop\.test\/xac-nhan-email#token=[A-Za-z0-9_-]{43}$/);
    } finally {
      await local.close();
    }
    const prod = await createTestContext({ config: { env: 'production', publicOrigin: ORIGIN, otpEmail: null } });
    try {
      const res = await prod.app.inject({
        method: 'POST', url: '/me/email', payload: { newEmail: 'moi@test.vn', currentPassword: 'matkhau-cu' }, cookies: session,
      });
      assert.equal(res.statusCode, 503);
    } finally {
      await prod.close();
    }
  });
});
