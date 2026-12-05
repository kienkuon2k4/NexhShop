import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword } from '../src/modules/identity/passwords.ts';
import { createUser } from '../src/modules/identity/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

const ORIGIN = 'https://shop.test';
type Jar = Record<string, string>;

/** Gộp cookie response trả về vào jar (cookie bị xóa thì bỏ khỏi jar). */
function absorb(jar: Jar, response: { cookies: Array<{ name: string; value: string; maxAge?: number }> }) {
  for (const cookie of response.cookies) {
    if (cookie.value === '' || cookie.maxAge === 0) delete jar[cookie.name];
    else jar[cookie.name] = cookie.value;
  }
  return jar;
}

describe('đăng nhập Google chế độ demo (không cấu hình Google, ngoài production)', () => {
  let ctx: TestContext;
  before(async () => { ctx = await createTestContext({ config: { publicOrigin: ORIGIN } }); });
  after(async () => { await ctx.close(); });
  beforeEach(async () => { await ctx.reset(); });

  async function start(jar: Jar) {
    const res = await ctx.app.inject({ method: 'GET', url: '/auth/google/start', cookies: jar });
    absorb(jar, res);
    return res;
  }
  const challenge = async (jar: Jar) =>
    (await ctx.app.inject({ method: 'GET', url: '/auth/google/challenge', cookies: jar })).json().challenge;
  const verify = async (jar: Jar, code: string) => {
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/google/verify', payload: { code }, cookies: jar });
    absorb(jar, res);
    return res;
  };

  test('nhận mã, nhập đúng thì tạo tài khoản người mua trong core; mã chỉ dùng một lần', async () => {
    const jar: Jar = {};
    const res = await start(jar);
    assert.equal(res.statusCode, 302);
    assert.equal(res.headers.location, `${ORIGIN}/xac-minh-google?status=sent`);
    const pending = await challenge(jar);
    assert.equal(pending.email, 'khachhang.google@gmail.com');
    assert.match(pending.devCode, /^\d{6}$/);
    assert.equal(await challenge({}), null);

    const ticket = jar.nextshop_google_otp;
    const ok = await verify(jar, pending.devCode);
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().user.role, 'CUSTOMER');
    const me = await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: sessionCookie(ok) });
    assert.equal(me.json().user.email, 'khachhang.google@gmail.com');
    assert.equal((await verify({ nextshop_google_otp: ticket }, pending.devCode)).statusCode, 410);

    // Đăng nhập lại (hết thời gian chờ gửi lại mã) dùng đúng tài khoản cũ.
    await ctx.redis.flushDb();
    const again: Jar = {};
    await start(again);
    const second = await verify(again, (await challenge(again)).devCode);
    assert.equal(second.json().user.id, ok.json().user.id);
    // Tài khoản tạo qua Google không đăng nhập được bằng mật khẩu.
    const login = await ctx.app.inject({
      method: 'POST', url: '/auth/login', payload: { email: 'khachhang.google@gmail.com', password: '!no-password' },
    });
    assert.equal(login.statusCode, 401);
  });

  test('sai 5 lần thì khóa mã; gửi lại mã phải chờ', async () => {
    const jar: Jar = {};
    await start(jar);
    const { devCode } = await challenge(jar);
    const wrong = devCode === '000000' ? '111111' : '000000';
    assert.equal((await verify(jar, '12ab')).statusCode, 400);
    for (let left = 4; left >= 1; left--) {
      const res = await verify(jar, wrong);
      assert.equal(res.statusCode, 400);
      assert.match(res.json().error.message, new RegExp(`còn ${left} lần`));
    }
    assert.equal((await verify(jar, wrong)).json().error.code, 'OTP_LOCKED');
    assert.equal((await verify({ nextshop_google_otp: jar.nextshop_google_otp ?? 'x' }, devCode)).statusCode, 410);

    const res = await start({});
    assert.equal(res.headers.location, `${ORIGIN}/xac-minh-google?status=wait`);
  });
});

describe('đăng nhập Google thật (OAuth + OTP qua email)', () => {
  let ctx: TestContext;
  let profile: Record<string, unknown>;
  let sentCode = '';
  const calls: string[] = [];

  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get('redirect_uri'), `${ORIGIN}/api/v1/auth/google/callback`);
      assert.ok(body.get('code_verifier'));
      return Response.json(body.get('code') === 'good' ? { access_token: 'tok' } : { error: 'invalid_grant' },
        { status: body.get('code') === 'good' ? 200 : 400 });
    }
    if (url.startsWith('https://openidconnect.googleapis.com')) return Response.json(profile);
    if (url.startsWith('https://api.resend.com')) {
      sentCode = /là (\d{6})/.exec(JSON.parse(String(init?.body)).text)![1];
      return Response.json({ id: 'mail' });
    }
    throw new Error(`fetch không mong đợi: ${url}`);
  }) as typeof fetch;

  before(async () => {
    ctx = await createTestContext({
      config: {
        publicOrigin: ORIGIN,
        google: { clientId: 'client', clientSecret: 'secret' },
        otpEmail: { apiKey: 'resend', from: 'NextShop <otp@shop.test>' },
      },
      fetch: fakeFetch,
    });
  });
  after(async () => { await ctx.close(); });
  beforeEach(async () => {
    await ctx.reset();
    profile = { sub: 'g-123', email: 'Admin@Test.vn', email_verified: true, name: 'Quản Trị' };
    calls.length = 0;
  });

  async function authorize(jar: Jar, code = 'good') {
    const start = await ctx.app.inject({ method: 'GET', url: '/auth/google/start', cookies: jar });
    absorb(jar, start);
    const google = new URL(start.headers.location as string);
    assert.equal(google.host, 'accounts.google.com');
    assert.equal(google.searchParams.get('code_challenge_method'), 'S256');
    const state = google.searchParams.get('state')!;
    const callback = await ctx.app.inject({
      method: 'GET', url: `/auth/google/callback?code=${code}&state=${state}`, cookies: jar,
    });
    absorb(jar, callback);
    return callback;
  }

  test('email Google đã có tài khoản: OTP gửi qua email, xác minh thì vào đúng tài khoản đó', async () => {
    await createUser(ctx.db, { id: 'admin', email: 'admin@test.vn', name: 'Admin', role: 'ADMIN', passwordHash: await hashPassword('x') });
    const jar: Jar = {};
    const callback = await authorize(jar);
    assert.equal(callback.headers.location, `${ORIGIN}/xac-minh-google?status=sent`);
    const { challenge } = (await ctx.app.inject({ method: 'GET', url: '/auth/google/challenge', cookies: jar })).json();
    assert.deepEqual(challenge, { email: 'admin@test.vn', devCode: null });

    const ok = await ctx.app.inject({ method: 'POST', url: '/auth/google/verify', payload: { code: sentCode }, cookies: jar });
    assert.equal(ok.json().user.id, 'admin');
    assert.equal(ok.json().user.role, 'ADMIN');
  });

  test('từ chối state sai, state dùng lại, mã Google sai và email chưa xác minh', async () => {
    const jar: Jar = {};
    const start = await ctx.app.inject({ method: 'GET', url: '/auth/google/start' });
    absorb(jar, start);
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const forged = await ctx.app.inject({ method: 'GET', url: `/auth/google/callback?code=good&state=khac`, cookies: jar });
    assert.equal(forged.headers.location, `${ORIGIN}/xac-minh-google?status=oauth`);
    // Không có cookie state của trình duyệt đã bắt đầu đăng nhập.
    const stolen = await ctx.app.inject({ method: 'GET', url: `/auth/google/callback?code=good&state=${state}` });
    assert.equal(stolen.headers.location, `${ORIGIN}/xac-minh-google?status=oauth`);

    assert.equal((await authorize({}, 'bad')).headers.location, `${ORIGIN}/xac-minh-google?status=oauth`);
    profile.email_verified = false;
    assert.equal((await authorize({})).headers.location, `${ORIGIN}/xac-minh-google?status=oauth`);
    assert.ok(!calls.some(url => url.startsWith('https://api.resend.com')));
  });
});

describe('production chưa cấu hình Google', () => {
  test('không có chế độ demo', async () => {
    const ctx = await createTestContext({ config: { publicOrigin: ORIGIN, env: 'production' } });
    try {
      const res = await ctx.app.inject({ method: 'GET', url: '/auth/google/start' });
      assert.equal(res.headers.location, `${ORIGIN}/xac-minh-google?status=config`);
    } finally {
      await ctx.close();
    }
  });
});
