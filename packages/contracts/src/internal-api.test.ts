import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internalApi } from './internal-api.ts';

const SERVICES = ['gateway', 'identity', 'core', 'ordering', 'search', 'media', 'payment', 'notification', 'chat'];

test('hợp đồng API nội bộ: tên service hợp lệ, đường dẫn khớp mẫu route', () => {
  for (const [name, endpoint] of Object.entries(internalApi)) {
    assert.ok(SERVICES.includes(endpoint.provider), name);
    assert.ok(endpoint.consumers.length > 0 && endpoint.consumers.every(c => SERVICES.includes(c) && c !== endpoint.provider), name);
    assert.ok(endpoint.route.startsWith('/internal/'), name);
    // path() với tham số mẫu cho ra đúng route (":x" thay bằng giá trị), tham số được mã hóa URL.
    const params = Object.fromEntries([...endpoint.route.matchAll(/:(\w+)/g)].map(([, key]) => [key, `${key} /x`]));
    const expected = endpoint.route.replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(`${key} /x`));
    assert.equal(endpoint.path(params as never), expected, name);
  }
});

test('phản hồi giữ đúng trường đã khai báo, bỏ trường thừa (provider thêm trường không làm hỏng bên gọi)', () => {
  const parsed = internalApi.shopsLookup.response.parse({ shops: [{ sellerId: 's', shopName: 'S', extra: 1 }], more: true });
  assert.deepEqual(parsed, { shops: [{ sellerId: 's', shopName: 'S' }] });
  assert.equal(internalApi.shopsLookup.response.safeParse({ shops: [{ sellerId: 's' }] }).success, false);
});
