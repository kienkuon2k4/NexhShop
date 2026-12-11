// Xác minh provider: mọi endpoint core cung cấp trong internalApi (@nextshop/contracts) trả đúng hợp đồng
// mà search và chat dựa vào. Thêm endpoint mới vào hợp đồng mà chưa có ca ở đây thì test đỏ.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { endpointsProvidedBy, internalApi, type InternalEndpointName } from '@nextshop/contracts';
import { INTERNAL_KEY_HEADER } from '@nextshop/platform/internal';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext();
  await ctx.reset();
  const seller = await ctx.signIn('shop-a', 'SELLER');
  await createShop(ctx.db, { sellerId: 'shop-a', shopName: 'Shop A', category: 'giadung' });
  const res = await ctx.app.inject({
    method: 'PUT', url: '/catalog/products/p-a', headers: seller.headers,
    payload: { title: 'Nồi chiên', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 5,
      image: 'https://example.com/a.jpg', bulletPoints: ['Bền'], shopName: 'Shop A' },
  });
  assert.equal(res.statusCode, 200, res.body);
});
after(async () => { await ctx.close(); });

const cases: Record<string, () => { params?: unknown; body?: unknown }> = {
  catalogSearchDocuments: () => ({ body: { ids: ['p-a'] } }),
  productsLookup: () => ({ body: { ids: ['p-a'] } }),
  shopsLookup: () => ({ body: { sellerIds: ['shop-a', 'nobody'] } }),
};

describe('hợp đồng API nội bộ: core là provider', () => {
  test('mỗi endpoint core cung cấp đều có ca xác minh', () => {
    assert.deepEqual(endpointsProvidedBy('core').sort(), Object.keys(cases).sort());
  });

  for (const name of endpointsProvidedBy('core')) {
    test(`${name}: phản hồi thật khớp hợp đồng và không rỗng`, async () => {
      const endpoint = internalApi[name as InternalEndpointName];
      const input = cases[name]!();
      const res = await ctx.app.inject({
        method: endpoint.method, url: endpoint.path(input.params as never),
        payload: endpoint.request.parse(input.body) as object | undefined,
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
