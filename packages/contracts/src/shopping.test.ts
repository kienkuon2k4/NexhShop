import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_CART_LINES, applyCartChanges, catalogQuerySchema, cartLineSchema, changeCartRequestSchema, checkoutRequestSchema,
  diffCarts, mergeCarts, type CartLine,
} from './index.ts';

const cart: CartLine[] = [{ productId: 'a', quantity: 1 }, { productId: 'giay', variant: 'Size 41', quantity: 2 }];

test('mỗi phân loại là một dòng riêng; số lượng 0 thì bỏ dòng', () => {
  assert.deepEqual(applyCartChanges(cart, [{ productId: 'giay', variant: 'Size 42', quantity: 1 }]),
    [...cart, { productId: 'giay', variant: 'Size 42', quantity: 1 }]);
  assert.deepEqual(applyCartChanges(cart, [{ productId: 'giay', variant: 'Size 41', quantity: 5 }])[1].quantity, 5);
  assert.deepEqual(applyCartChanges(cart, [{ productId: 'giay', variant: 'Size 41', quantity: 0 }]), [cart[0]]);
  // Bỏ dòng không có trong giỏ: không đổi gì.
  assert.deepEqual(applyCartChanges(cart, [{ productId: 'giay', quantity: 0 }]), cart);
});

test('gộp giỏ lúc đăng nhập: dòng trùng lấy số lượng lớn hơn, gộp lại không tăng thêm', () => {
  const guest: CartLine[] = [{ productId: 'giay', variant: 'Size 41', quantity: 1 }, { productId: 'a', quantity: 4 }, { productId: 'b', quantity: 1 }];
  const merged = mergeCarts(cart, guest);
  assert.deepEqual(merged, [{ productId: 'a', quantity: 4 }, { productId: 'giay', variant: 'Size 41', quantity: 2 }, { productId: 'b', quantity: 1 }]);
  assert.deepEqual(mergeCarts(merged, guest), merged);
});

test('giỏ không vượt quá số dòng tối đa của một lần đặt hàng', () => {
  const many = Array.from({ length: MAX_CART_LINES + 5 }, (_, index) => ({ productId: `p${index}`, quantity: 1 }));
  const full = applyCartChanges([], many);
  assert.equal(full.length, MAX_CART_LINES);
  assert.ok(checkoutRequestSchema.safeParse({
    checkoutId: crypto.randomUUID(), addressId: 'x', paymentMethod: 'COD', items: full,
  }).success);
});

test('so hai giỏ ra đúng các thay đổi', () => {
  const after: CartLine[] = [{ productId: 'giay', variant: 'Size 41', quantity: 3 }, { productId: 'b', quantity: 1 }];
  const changes = diffCarts(cart, after);
  assert.deepEqual(changes, [
    { productId: 'a', quantity: 0 }, { productId: 'giay', variant: 'Size 41', quantity: 3 }, { productId: 'b', quantity: 1 },
  ]);
  assert.deepEqual(applyCartChanges(cart, changes), after);
  assert.deepEqual(diffCarts(cart, cart), []);
});

test('dữ liệu giỏ hàng gửi lên phải hợp lệ', () => {
  assert.ok(!cartLineSchema.safeParse({ productId: 'a', quantity: 0 }).success);
  assert.ok(!cartLineSchema.safeParse({ productId: '', quantity: 1 }).success);
  assert.ok(!cartLineSchema.safeParse({ productId: 'a', quantity: 1000 }).success);
  assert.ok(changeCartRequestSchema.safeParse({ changes: [{ productId: 'a', quantity: 0 }] }).success);
  assert.ok(!changeCartRequestSchema.safeParse({ changes: [] }).success);
});

test('query danh mục: danh sách id, giới hạn trang', () => {
  assert.deepEqual(catalogQuerySchema.parse({ ids: ' a,b,,a ' }).ids, ['a', 'b']);
  assert.equal(catalogQuerySchema.parse({}).limit, undefined);
  assert.equal(catalogQuerySchema.parse({ flash: '1' }).flash, true);
  assert.equal(catalogQuerySchema.parse({ limit: '20', offset: '40' }).offset, 40);
  for (const bad of [{ limit: '0' }, { limit: '101' }, { offset: '-1' }, { category: 'xe-may' }, { sort: 'x' }, { flash: 'no' },
    { ids: Array.from({ length: 101 }, (_, index) => `p${index}`).join(',') }]) {
    assert.ok(!catalogQuerySchema.safeParse(bad).success, JSON.stringify(bad));
  }
});
