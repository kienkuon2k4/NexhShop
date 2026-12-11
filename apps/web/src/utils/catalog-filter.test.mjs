// Chạy: node --test src/utils/catalog-filter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { isLanding, parseListing, sortProducts } = await import('./catalog-filter.ts');

const ids = list => list.map(p => p.id);

test('đọc trạng thái danh sách từ URL', () => {
  assert.deepEqual(parseListing({}), { q: '', category: 'all', sort: 'featured', page: 1, filters: {} });
  assert.deepEqual(parseListing({ q: '  nồi ', cat: 'giadung', sort: 'price_asc', page: '3' }),
    { q: 'nồi', category: 'giadung', sort: 'price_asc', page: 3, filters: {} });
  // Có từ khóa: mặc định theo độ liên quan; cách sắp xếp search không hỗ trợ thì bỏ qua.
  assert.equal(parseListing({ q: 'nồi' }).sort, 'relevance');
  assert.equal(parseListing({ q: 'nồi', sort: 'newest' }).sort, 'relevance');
  assert.equal(parseListing({ sort: 'relevance' }).sort, 'featured');
});

test('giá trị lạ trên URL thì về mặc định, không lỗi', () => {
  assert.deepEqual(parseListing({ q: ['a', 'b'], cat: 'constructor', sort: 'xyz', page: '-1' }),
    { q: 'a', category: 'all', sort: 'relevance', page: 1, filters: {} });
  for (const page of ['0', '1.5', 'abc', '', '99999999', 'Infinity']) assert.equal(parseListing({ page }).page, 1);
  assert.equal(parseListing({ q: 'x'.repeat(500) }).q.length, 200);
});

test('bộ lọc trên URL: chỉ giữ giá trị hợp lệ', () => {
  const filters = params => parseListing(params).filters;
  assert.deepEqual(filters({ min: '100000', max: '500000', rating: '4', stock: '1', mall: '1' }),
    { minPrice: 100000, maxPrice: 500000, minRating: 4, inStock: true, mall: true });
  // Nhập ngược thì đổi chỗ.
  assert.deepEqual(filters({ min: '500000', max: '100000' }), { minPrice: 100000, maxPrice: 500000 });
  assert.deepEqual(filters({ min: '0', max: '-5', rating: '6', stock: 'true', mall: '0' }), {});
  assert.deepEqual(filters({ min: '1e9', max: '99999999999', rating: '4.5' }), {});
});

test('chỉ trang chủ không lọc mới hiện banner và các khối nổi bật', () => {
  assert.equal(isLanding(parseListing({})), true);
  for (const params of [{ q: 'a' }, { cat: 'flash' }, { page: '2' }, { sort: 'newest' }, { min: '1000' }, { stock: '1' }]) {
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
