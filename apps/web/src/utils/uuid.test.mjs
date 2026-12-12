import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { z } from 'zod';

const { newUuid } = await import('./uuid.ts');
// Cùng kiểu kiểm tra với checkoutId ở server (packages/contracts/src/payments.ts).
const uuid = z.uuid();

test('có crypto.randomUUID thì dùng luôn', () => {
  assert.equal(newUuid({ randomUUID: () => 'from-native', getRandomValues: () => assert.fail() }), 'from-native');
});

test('không có crypto.randomUUID (HTTP, không phải localhost): tự tạo UUID v4 hợp lệ', () => {
  const insecure = { getRandomValues: array => webcrypto.getRandomValues(array) };
  const ids = Array.from({ length: 200 }, () => newUuid(insecure));
  for (const id of ids) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(uuid.safeParse(id).success, id);
  }
  assert.equal(new Set(ids).size, ids.length);
  // Byte toàn 0 hay toàn 1 vẫn ra đúng phiên bản và biến thể.
  assert.equal(newUuid({ getRandomValues: array => array.fill(0) }), '00000000-0000-4000-8000-000000000000');
  assert.equal(newUuid({ getRandomValues: array => array.fill(255) }), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
});
