// Chạy: node --test src/utils/companions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { suggestCompanions } = await import('./companions.ts');

const p = (id, extra = {}) => ({
  id, slug: id, title: id, category: 'giadung', price: 100, rating: 4, reviewsCount: 0, soldCount: 0, inStock: true, sellerId: 's1', ...extra,
});

test('không gợi ý chính nó và hàng đã hết', () => {
  const main = p('main');
  const catalog = [main, p('het', { inStock: false }), p('het2', { stockQuantity: 0 }), p('con')];
  assert.deepEqual(suggestCompanions(main, catalog).map(x => x.id), ['con']);
});

test('ưu tiên cùng shop + cùng ngành, rồi cùng shop, rồi cùng ngành; khác cả hai thì bỏ', () => {
  const main = p('main');
  const catalog = [
    main,
    p('khac-ca-hai', { sellerId: 's9', category: 'dientu', rating: 5 }),
    p('cung-nganh', { sellerId: 's2', rating: 5 }),
    p('cung-shop', { category: 'dientu', rating: 5 }),
    p('cung-ca-hai', { rating: 1 }),
  ];
  assert.deepEqual(suggestCompanions(main, catalog, 5).map(x => x.id), ['cung-ca-hai', 'cung-shop', 'cung-nganh']);
});

test('trong cùng nhóm: bán chạy, điểm, số đánh giá; thứ tự ổn định', () => {
  const main = p('main');
  const catalog = [main, p('b', { rating: 4.5 }), p('a', { rating: 4.5 }), p('nhieu-dg', { rating: 4.5, reviewsCount: 9 }), p('hot', { soldCount: 50, rating: 3 })];
  assert.deepEqual(suggestCompanions(main, catalog, 4).map(x => x.id), ['hot', 'nhieu-dg', 'a', 'b']);
});

test('sản phẩm không có shop: chỉ dựa vào ngành hàng', () => {
  const main = p('main', { sellerId: undefined });
  const catalog = [main, p('x', { sellerId: undefined, category: 'dientu' }), p('y')];
  assert.deepEqual(suggestCompanions(main, catalog).map(x => x.id), ['y']);
});

test('giới hạn số gợi ý; danh mục rỗng trả mảng rỗng', () => {
  const main = p('main');
  assert.equal(suggestCompanions(main, [main, p('1'), p('2'), p('3')], 2).length, 2);
  assert.deepEqual(suggestCompanions(main, []), []);
});
