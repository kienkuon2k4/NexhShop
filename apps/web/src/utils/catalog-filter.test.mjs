// Chạy: node --test src/utils/catalog-filter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { filterByCategory, isLanding, parseListing, sortProducts } = await import('./catalog-filter.ts');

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

test('đọc trạng thái danh sách từ URL', () => {
  assert.deepEqual(parseListing({}), { q: '', category: 'all', sort: 'featured', page: 1 });
  assert.deepEqual(parseListing({ q: '  nồi ', cat: 'giadung', sort: 'price_asc', page: '3' }),
    { q: 'nồi', category: 'giadung', sort: 'price_asc', page: 3 });
  // Có từ khóa: mặc định theo độ liên quan; cách sắp xếp search không hỗ trợ thì bỏ qua.
  assert.equal(parseListing({ q: 'nồi' }).sort, 'relevance');
  assert.equal(parseListing({ q: 'nồi', sort: 'newest' }).sort, 'relevance');
  assert.equal(parseListing({ sort: 'relevance' }).sort, 'featured');
});

test('giá trị lạ trên URL thì về mặc định, không lỗi', () => {
  assert.deepEqual(parseListing({ q: ['a', 'b'], cat: 'constructor', sort: 'xyz', page: '-1' }),
    { q: 'a', category: 'all', sort: 'relevance', page: 1 });
  for (const page of ['0', '1.5', 'abc', '', '99999999', 'Infinity']) assert.equal(parseListing({ page }).page, 1);
  assert.equal(parseListing({ q: 'x'.repeat(500) }).q.length, 200);
});

test('chỉ trang chủ không lọc mới hiện banner và các khối nổi bật', () => {
  assert.equal(isLanding(parseListing({})), true);
  for (const params of [{ q: 'a' }, { cat: 'flash' }, { page: '2' }, { sort: 'newest' }]) {
    assert.equal(isLanding(parseListing(params)), false);
  }
});

test('sắp xếp kết quả tìm kiếm dự phòng theo giá đang bán (kể cả giá flash sale)', () => {
  const items = [{ id: 'a', price: 300, rating: 4, reviewsCount: 1 }, { id: 'b', price: 500, isFlashSale: true, flashSalePrice: 100, rating: 4, reviewsCount: 9 }, { id: 'c', price: 200, rating: 5, reviewsCount: 1 }];
  assert.deepEqual(ids(sortProducts(items, 'price_asc')), ['b', 'c', 'a']);
  assert.deepEqual(ids(sortProducts(items, 'price_desc')), ['a', 'c', 'b']);
  assert.deepEqual(ids(sortProducts(items, 'rating')), ['c', 'b', 'a']);
  assert.equal(sortProducts(items, 'relevance'), items);
});
