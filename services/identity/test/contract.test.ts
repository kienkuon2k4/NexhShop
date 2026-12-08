// Xác minh provider: mọi endpoint identity cung cấp trong internalApi (@nextshop/contracts) trả đúng hợp đồng
// mà gateway, core, ordering, chat, notification dựa vào. Thêm endpoint mới vào hợp đồng mà chưa có ca ở đây thì test đỏ.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { endpointsProvidedBy, internalApi, type InternalEndpointName } from '@nextshop/contracts';
import { INTERNAL_KEY_HEADER } from '@nextshop/platform/internal';
import { hashPassword } from '../src/domain/passwords.ts';
import { createAddress, createUser } from '../src/data/repository.ts';
import { createTestContext, sessionCookie, type TestContext } from './helpers.ts';

let ctx: TestContext;
let sessionToken: string;
let addressId: string;

before(async () => {
  ctx = await createTestContext();
  await ctx.reset();
  await createUser(ctx.db, { id: 'buyer', email: 'buyer@test.vn', name: 'Người Mua', phone: null, passwordHash: await hashPassword('matkhau123') });
  const login = await ctx.app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'buyer@test.vn', password: 'matkhau123' } });
  sessionToken = sessionCookie(login).nextshop_session;
  [{ id: addressId }] = await createAddress(ctx.db, 'buyer', {
    receiverName: 'Người Mua', phone: '0988123456', addressLine: 'Số 1', ward: 'P', district: 'Q', city: 'Hà Nội',
    label: 'HOME', isDefault: true,
  });
});
after(async () => { await ctx.close(); });

const cases: Record<string, () => { params?: unknown; body?: unknown }> = {
  sessionToken: () => ({ body: { sessionToken } }),
  usersLookup: () => ({ body: { ids: ['buyer', 'khong-co'] } }),
  userAddress: () => ({ params: { userId: 'buyer', addressId } }),
};

describe('hợp đồng API nội bộ: identity là provider', () => {
  test('mỗi endpoint identity cung cấp đều có ca xác minh', () => {
    assert.deepEqual(endpointsProvidedBy('identity').sort(), Object.keys(cases).sort());
  });

  for (const name of endpointsProvidedBy('identity')) {
    test(`${name}: phản hồi thật khớp hợp đồng và không rỗng`, async () => {
      const endpoint = internalApi[name as InternalEndpointName];
      const input = cases[name]!();
      const body = endpoint.request.parse(input.body);
      const res = await ctx.app.inject({
        method: endpoint.method, url: endpoint.path(input.params as never), payload: body as object | undefined,
        headers: { [INTERNAL_KEY_HEADER]: ctx.config.internalApiKey },
      });
      assert.equal(res.statusCode, 200, res.body);
      const parsed = endpoint.response.safeParse(res.json());
      assert.ok(parsed.success, parsed.success ? '' : parsed.error.message);
      // Danh sách rỗng khớp mọi schema mảng: phải có ít nhất một phần tử thì mới kiểm được trường.
      assert.ok(Object.values(parsed.data as object).every(value => !Array.isArray(value) || value.length > 0));
    });
  }
});
