// Chạy: node --test src/utils/catalog-filter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { filterByCategory } = await import('./catalog-filter.ts');

const catalog = [
  { id: 'a', category: 'giadung', isFlashSale: true, flashSalePrice: 90 },
  { id: 'b', category: 'dientu' },
  { id: 'c', category: 'dientu', isFlashSale: true },
  { id: 'd', category: 'giadung', isFlashSale: false, flashSalePrice: 50 },
];
const ids = list => list.map(p => p.id);

test('all: giữ nguyên danh sách', () => assert.deepEqual(ids(filterByCategory(catalog, 'all')), ['a', 'b', 'c', 'd']));
test('flash: chỉ sản phẩm đang flash sale và có giá flash', () => assert.deepEqual(ids(filterByCategory(catalog, 'flash')), ['a']));
test('ngành hàng', () => assert.deepEqual(ids(filterByCategory(catalog, 'dientu')), ['b', 'c']));
test('ngành hàng không tồn tại: rỗng', () => assert.deepEqual(filterByCategory(catalog, 'khong-co'), []));
