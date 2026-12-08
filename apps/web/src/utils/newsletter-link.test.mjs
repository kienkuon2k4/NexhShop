// Chạy: node --test src/utils/newsletter-link.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseNewsletterHash } = await import('./newsletter-link.ts');
const token = 'A'.repeat(42) + '_';

test('link xác nhận và link hủy', () => {
  assert.deepEqual(parseNewsletterHash(`#confirm=${token}`), { kind: 'confirm', token });
  assert.deepEqual(parseNewsletterHash(`#unsubscribe=${token}`), { kind: 'unsubscribe', token });
  assert.deepEqual(parseNewsletterHash(`confirm=${token}`), { kind: 'confirm', token }, 'không có dấu #');
});

test('thiếu token, token sai định dạng hoặc hành động lạ: không hợp lệ', () => {
  for (const hash of ['', '#', '#confirm=', '#confirm=ngan', `#confirm=${token}x`, `#delete=${token}`, `#confirm=${'!'.repeat(43)}`]) {
    assert.deepEqual(parseNewsletterHash(hash), { kind: 'invalid' }, hash);
  }
});
