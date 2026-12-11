import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartProblems, groupByShop, lineLimits, pricingLines } from './cart-checks.ts';

const SIZES = { name: 'Size', options: [{ label: 'M', price: 100_000 }, { label: 'L', price: 150_000 }] };
const product = (overrides = {}) => ({
  id: 'ao', title: 'Áo', price: 100_000, inStock: true, stockQuantity: 5, sellerId: 's1', shopName: 'Shop Áo', ...overrides,
});
const line = (overrides = {}, quantity = 1, selectedVariant) => ({ product: product(overrides), quantity, selectedVariant });

test('dòng hợp lệ thì không có vấn đề', () => {
  assert.deepEqual(cartProblems([line(), line({ id: 'b', variants: SIZES }, 1, 'M')]), [null, null]);
});

test('báo hết hàng, thiếu phân loại và phân loại đã ngừng bán', () => {
  const [soldOut, missing, gone, removed] = cartProblems([
    line({ id: 'a', stockQuantity: 0 }),
    line({ id: 'b', variants: SIZES }),
    line({ id: 'c', variants: SIZES }, 1, 'XL'),
    line({ id: 'd' }, 1, 'M'),
  ]);
  assert.match(soldOut, /hết hàng/);
  assert.match(missing, /chọn phân loại/);
  assert.match(gone, /"XL" không còn bán/);
  assert.match(removed, /thêm lại/);
});

test('tồn kho tính chung cho mọi phân loại của một sản phẩm', () => {
  const items = [line({ variants: SIZES }, 3, 'M'), line({ variants: SIZES }, 3, 'L')];
  assert.deepEqual(cartProblems(items).map(problem => /Chỉ còn 5/.test(problem)), [true, true]);
  assert.deepEqual(lineLimits(items, 999), [2, 2]);
  assert.deepEqual(cartProblems([line({ variants: SIZES }, 3, 'M'), line({ variants: SIZES }, 2, 'L')]), [null, null]);
});

test('giới hạn số lượng không bao giờ dưới 1, không vượt mức tối đa mỗi dòng', () => {
  assert.deepEqual(lineLimits([line({ stockQuantity: 0 }, 2)], 999), [1]);
  assert.deepEqual(lineLimits([line({ stockQuantity: undefined })], 999), [999]);
});

test('tính tiền theo giá của phân loại, kể cả khi đang flash sale', () => {
  const flash = { isFlashSale: true, flashSalePrice: 80_000 };
  assert.deepEqual(pricingLines([line({ variants: SIZES }, 2, 'L'), line({ id: 'b', variants: SIZES, ...flash }, 1, 'L')]), [
    { sellerId: 's1', unitPrice: 150_000, quantity: 2 },
    { sellerId: 's1', unitPrice: 120_000, quantity: 1 },
  ]);
});

test('nhóm theo gian hàng, giữ thứ tự thêm vào giỏ', () => {
  const shops = groupByShop([line(), line({ id: 'b', sellerId: 's2', shopName: 'Shop B' }), line({ id: 'c' })]);
  assert.deepEqual(shops, [
    { sellerId: 's1', shopName: 'Shop Áo', indexes: [0, 2] },
    { sellerId: 's2', shopName: 'Shop B', indexes: [1] },
  ]);
});
