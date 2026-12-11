import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { hashPassword, verifyPassword } from '../src/domain/passwords.ts';
import { createUser } from '../src/data/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });
beforeEach(async () => { await ctx.reset(); });

const register = (body: object) => ctx.app.inject({ method: 'POST', url: '/auth/register', payload: body });
const login = (body: object, ip = '10.0.0.1') =>
  ctx.app.inject({ method: 'POST', url: '/auth/login', payload: body, headers: { 'x-forwarded-for': ip } });

describe('mật khẩu', () => {
  test('hash không chứa mật khẩu gốc và chỉ khớp đúng mật khẩu', async () => {
    const hash = await hashPassword('mat-khau-dung');
    assert.ok(!hash.includes('mat-khau-dung'));
    assert.equal(await verifyPassword('mat-khau-dung', hash), true);
    assert.equal(await verifyPassword('mat-khau-sai', hash), false);
    assert.equal(await verifyPassword('x', 'dinh-dang-la'), false);
  });
});

describe('đăng ký và đăng nhập', () => {
  test('đăng ký tạo phiên, /auth/me trả đúng user, không lộ hash', async () => {
    const res = await register({ email: '  An@Example.VN ', password: 'matkhau123', name: 'Nguyễn An' });
    assert.equal(res.statusCode, 201);
    const { user } = res.json();
    assert.equal(user.email, 'an@example.vn');
    assert.equal(user.role, 'CUSTOMER');
    assert.equal(JSON.stringify(res.json()).includes('scrypt'), false);

    const cookie = res.cookies.find(c => c.name === 'nextshop_session')!;
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'Lax');

    const me = await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: sessionCookie(res) });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.id, user.id);
  });

  test('không cho đăng ký trùng email và mật khẩu quá ngắn', async () => {
    assert.equal((await register({ email: 'a@b.vn', password: 'matkhau123' })).statusCode, 201);
    const dup = await register({ email: 'A@B.vn', password: 'matkhau456' });
    assert.equal(dup.statusCode, 409);
    assert.equal(dup.json().error.code, 'EMAIL_TAKEN');
    const short = await register({ email: 'c@b.vn', password: '123' });
    assert.equal(short.statusCode, 400);
    assert.equal(short.json().error.code, 'VALIDATION_ERROR');
  });

  test('sai mật khẩu và email không tồn tại trả cùng một lỗi', async () => {
    await register({ email: 'a@b.vn', password: 'matkhau123' });
    const wrong = await login({ email: 'a@b.vn', password: 'sai-roi' });
    const missing = await login({ email: 'khong-co@b.vn', password: 'sai-roi' });
    assert.equal(wrong.statusCode, 401);
    assert.deepEqual(wrong.json(), missing.json());
    assert.equal(wrong.cookies.length, 0);
  });

  test('đăng nhập bằng email phụ vào đúng tài khoản', async () => {
    const user = await createUser(ctx.db, {
      id: 'usr-seller-02', email: 'fashion@nextshop.vn', name: 'Fashion', role: 'SELLER',
      passwordHash: await hashPassword('123456'),
    });
    await ctx.db.query(`INSERT INTO identity.user_emails (email, user_id) VALUES ('thoitrang@nextshop.vn', $1)`, [user.id]);
    const res = await login({ email: 'thoitrang@nextshop.vn', password: '123456' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.id, 'usr-seller-02');
    assert.equal(res.json().user.email, 'fashion@nextshop.vn');
    assert.equal(res.json().user.role, 'SELLER');
  });

  test('khóa tạm sau 5 lần sai; đổi X-Forwarded-For giả không né được', async () => {
    await register({ email: 'a@b.vn', password: 'matkhau123' });
    for (let i = 0; i < 5; i++) {
      assert.equal((await login({ email: 'a@b.vn', password: 'sai' }, `10.0.0.${i}`)).statusCode, 401);
    }
    const blocked = await login({ email: 'a@b.vn', password: 'matkhau123' }, '10.9.9.9');
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error.code, 'TOO_MANY_ATTEMPTS');
    // Email khác không bị ảnh hưởng.
    await register({ email: 'c@b.vn', password: 'matkhau123' });
    assert.equal((await login({ email: 'c@b.vn', password: 'matkhau123' })).statusCode, 200);
  });

  test('sau gateway (tin X-Forwarded-For): khóa theo IP, và trần theo email khi IP bị đổi liên tục', async () => {
    const behindGateway = await createTestContext({ config: { trustProxy: 1 } });
    try {
      const attempt = (password: string, ip: string) => behindGateway.app.inject({
        method: 'POST', url: '/auth/login', payload: { email: 'a@b.vn', password }, headers: { 'x-forwarded-for': ip },
      });
      await behindGateway.app.inject({ method: 'POST', url: '/auth/register', payload: { email: 'a@b.vn', password: 'matkhau123' } });
      for (let i = 0; i < 5; i++) assert.equal((await attempt('sai', '10.0.0.1')).statusCode, 401);
      assert.equal((await attempt('matkhau123', '10.0.0.1')).statusCode, 429);
      // Chủ tài khoản ở IP khác vẫn đăng nhập được.
      assert.equal((await attempt('matkhau123', '10.0.0.2')).statusCode, 200);
      // Đổi IP giả mỗi lần: tổng 20 lần sai thì khóa email ở mọi IP.
      for (let i = 0; i < 15; i++) assert.equal((await attempt('sai', `10.1.0.${i}`)).statusCode, 401);
      assert.equal((await attempt('matkhau123', '10.2.0.1')).statusCode, 429);
    } finally {
      await behindGateway.close();
    }
  });

  test('đăng xuất hủy phiên phía server', async () => {
    const res = await register({ email: 'a@b.vn', password: 'matkhau123' });
    const cookies = sessionCookie(res);
    assert.equal((await ctx.app.inject({ method: 'POST', url: '/auth/logout', cookies })).statusCode, 204);
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies })).statusCode, 401);
  });

  test('cookie giả hoặc thiếu cookie đều bị từ chối', async () => {
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/auth/me' })).statusCode, 401);
    const fake = await ctx.app.inject({ method: 'GET', url: '/auth/me', cookies: { nextshop_session: 'a'.repeat(43) } });
    assert.equal(fake.statusCode, 401);
  });
});

describe('hồ sơ và sổ địa chỉ', () => {
  const address = {
    receiverName: 'Nguyễn Văn Mua', phone: '0988 123 456', addressLine: 'Số 18 Cầu Giấy',
    ward: 'Quan Hoa', district: 'Cầu Giấy', city: 'Hà Nội', label: 'HOME',
  };

  async function signedIn(email = 'a@b.vn') {
    return sessionCookie(await register({ email, password: 'matkhau123' }));
  }

  test('cập nhật tên và số điện thoại', async () => {
    const cookies = await signedIn();
    const res = await ctx.app.inject({ method: 'PATCH', url: '/me', cookies, payload: { name: 'Tên Mới', phone: '0901 234 567' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().user.name, 'Tên Mới');
    assert.equal(res.json().user.phone, '0901 234 567');
  });

  test('địa chỉ theo danh mục mới không có quận/huyện', async () => {
    const cookies = await signedIn();
    const { district: _, ...modern } = { ...address, ward: 'Phường Cầu Giấy' };
    const added = await ctx.app.inject({ method: 'POST', url: '/me/addresses', cookies, payload: modern });
    assert.equal(added.statusCode, 201, added.body);
    const [saved] = added.json().addresses;
    assert.deepEqual([saved.ward, saved.district, saved.city], ['Phường Cầu Giấy', '', 'Hà Nội']);
    const noWard = await ctx.app.inject({ method: 'POST', url: '/me/addresses', cookies, payload: { ...modern, ward: '' } });
    assert.equal(noWard.statusCode, 400);
  });

  test('địa chỉ đầu tiên tự thành mặc định, luôn chỉ có một mặc định', async () => {
    const cookies = await signedIn();
    const first = await ctx.app.inject({ method: 'POST', url: '/me/addresses', cookies, payload: address });
    assert.equal(first.statusCode, 201);
    assert.equal(first.json().addresses[0].isDefault, true);

    const second = await ctx.app.inject({
      method: 'POST', url: '/me/addresses', cookies, payload: { ...address, label: 'WORK', isDefault: true },
    });
    const list = second.json().addresses;
    assert.equal(list.length, 2);
    assert.deepEqual(list.map((a: { label: string; isDefault: boolean }) => [a.label, a.isDefault]), [['WORK', true], ['HOME', false]]);

    // Xóa địa chỉ mặc định thì địa chỉ còn lại thành mặc định.
    const removed = await ctx.app.inject({ method: 'DELETE', url: `/me/addresses/${list[0].id}`, cookies });
    assert.equal(removed.json().addresses.length, 1);
    assert.equal(removed.json().addresses[0].isDefault, true);
  });

  test('không đọc hay sửa được địa chỉ của người khác', async () => {
    const owner = await signedIn('chu@b.vn');
    const created = await ctx.app.inject({ method: 'POST', url: '/me/addresses', cookies: owner, payload: address });
    const id = created.json().addresses[0].id;

    const other = await signedIn('khac@b.vn');
    assert.deepEqual((await ctx.app.inject({ method: 'GET', url: '/me/addresses', cookies: other })).json().addresses, []);
    assert.equal((await ctx.app.inject({ method: 'PUT', url: `/me/addresses/${id}`, cookies: other, payload: address })).statusCode, 404);
    assert.equal((await ctx.app.inject({ method: 'DELETE', url: `/me/addresses/${id}`, cookies: other })).statusCode, 404);
  });

  test('chưa đăng nhập thì không truy cập được', async () => {
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/me/addresses' })).statusCode, 401);
  });
});

test('/health báo Postgres và Redis đang chạy', async () => {
  const res = await ctx.app.inject({ method: 'GET', url: '/health' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok', postgres: 'up', redis: 'up' });
});
