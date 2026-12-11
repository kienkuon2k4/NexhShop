import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { MAX_CART_LINES, MAX_WISHLIST_ITEMS, type CartLine } from '@nextshop/contracts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => { ctx = await createTestContext(); });
after(async () => { await ctx.close(); });

let seller: Session, buyer: Session, other: Session;

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const addProduct = async (id: string) => {
  const res = await call(seller, 'PUT', `/catalog/products/${id}`, {
    title: `Sản phẩm ${id}`, slug: id, category: 'giadung', price: 100_000, stockQuantity: 5,
  });
  assert.equal(res.statusCode, 200, res.body);
};

beforeEach(async () => {
  await ctx.reset();
  seller = await ctx.signIn('seller', 'SELLER');
  buyer = await ctx.signIn('buyer');
  other = await ctx.signIn('other');
  await createShop(ctx.db, { sellerId: 'seller', shopName: 'Shop A', category: 'giadung' });
  for (const id of ['p-1', 'p-2']) await addProduct(id);
});

describe('giỏ hàng của tài khoản', () => {
  const cart = async (who = buyer): Promise<CartLine[]> => (await call(who, 'GET', '/me/cart')).json().lines;

  test('phải đăng nhập; mỗi người một giỏ', async () => {
    for (const [method, url] of [['GET', '/me/cart'], ['POST', '/me/cart/merge'], ['PATCH', '/me/cart']] as const) {
      assert.equal((await call(null, method, url, method === 'GET' ? undefined : {})).statusCode, 401, url);
    }
    assert.deepEqual(await cart(), []);
    await call(buyer, 'PATCH', '/me/cart', { changes: [{ productId: 'p-1', quantity: 2 }] });
    assert.deepEqual(await cart(), [{ productId: 'p-1', quantity: 2 }]);
    assert.deepEqual(await cart(other), []);
  });

  test('gộp giỏ khách lúc đăng nhập, gộp lại không nhân đôi số lượng', async () => {
    await call(buyer, 'PATCH', '/me/cart', { changes: [{ productId: 'p-1', quantity: 3 }] });
    const guest = { lines: [{ productId: 'p-1', quantity: 1 }, { productId: 'p-2', variant: 'Size M', quantity: 1 }] };
    const merged = [{ productId: 'p-1', quantity: 3 }, { productId: 'p-2', variant: 'Size M', quantity: 1 }];
    assert.deepEqual((await call(buyer, 'POST', '/me/cart/merge', guest)).json().lines, merged);
    assert.deepEqual((await call(buyer, 'POST', '/me/cart/merge', guest)).json().lines, merged);
    assert.deepEqual(await cart(), merged);
  });

  test('đổi số lượng, bỏ dòng; phân loại khác nhau là dòng khác nhau', async () => {
    await call(buyer, 'PATCH', '/me/cart', { changes: [
      { productId: 'p-1', variant: 'Đỏ', quantity: 1 }, { productId: 'p-1', variant: 'Xanh', quantity: 2 }, { productId: 'p-2', quantity: 1 },
    ] });
    const changed = await call(buyer, 'PATCH', '/me/cart', { changes: [
      { productId: 'p-1', variant: 'Đỏ', quantity: 0 }, { productId: 'p-2', quantity: 7 },
    ] });
    assert.deepEqual(changed.json().lines, [{ productId: 'p-1', variant: 'Xanh', quantity: 2 }, { productId: 'p-2', quantity: 7 }]);
  });

  test('dữ liệu sai bị từ chối, giỏ không vượt số dòng tối đa', async () => {
    for (const changes of [[], [{ productId: 'p-1', quantity: -1 }], [{ productId: 'p-1', quantity: 1000 }], [{ quantity: 1 }]]) {
      assert.equal((await call(buyer, 'PATCH', '/me/cart', { changes })).statusCode, 400);
    }
    const many = Array.from({ length: MAX_CART_LINES }, (_, index) => ({ productId: `x-${index}`, quantity: 1 }));
    await call(buyer, 'POST', '/me/cart/merge', { lines: many });
    await call(buyer, 'PATCH', '/me/cart', { changes: [{ productId: 'p-1', quantity: 1 }] });
    const lines = await cart();
    assert.equal(lines.length, MAX_CART_LINES);
    assert.ok(!lines.some(line => line.productId === 'p-1'));
  });

  test('hai thiết bị sửa cùng lúc không ghi đè nhau', async () => {
    await Promise.all(Array.from({ length: 8 }, (_, index) =>
      call(buyer, 'PATCH', '/me/cart', { changes: [{ productId: `x-${index}`, quantity: 1 }] })));
    assert.equal((await cart()).length, 8);
  });
});

describe('sản phẩm yêu thích', () => {
  const saved = async (who = buyer): Promise<string[]> =>
    (await call(who, 'GET', '/me/wishlist')).json().products.map((product: { id: string }) => product.id);

  test('thêm, bỏ; mới thêm đứng trước; mỗi người một danh sách', async () => {
    assert.equal((await call(null, 'GET', '/me/wishlist')).statusCode, 401);
    assert.equal((await call(null, 'PUT', '/me/wishlist/p-1')).statusCode, 401);
    for (const id of ['p-1', 'p-2', 'p-1']) assert.equal((await call(buyer, 'PUT', `/me/wishlist/${id}`)).statusCode, 204);
    assert.deepEqual(await saved(), ['p-2', 'p-1']);
    assert.deepEqual(await saved(other), []);
    assert.equal((await call(buyer, 'DELETE', '/me/wishlist/p-2')).statusCode, 204);
    assert.equal((await call(buyer, 'DELETE', '/me/wishlist/p-2')).statusCode, 204);
    assert.deepEqual(await saved(), ['p-1']);
  });

  test('sản phẩm ngừng bán không hiện và không lưu được', async () => {
    await call(buyer, 'PUT', '/me/wishlist/p-1');
    await call(seller, 'DELETE', '/catalog/products/p-1');
    assert.deepEqual(await saved(), []);
    assert.equal((await call(buyer, 'PUT', '/me/wishlist/p-1')).statusCode, 404);
    assert.equal((await call(buyer, 'PUT', '/me/wishlist/khong-co')).statusCode, 404);
  });

  test('giới hạn số sản phẩm đã lưu', async () => {
    await ctx.db.query(`
      INSERT INTO catalog.products (id, seller_id, shop_name, title, price, data, on_hand)
      SELECT 'many-' || n, 'seller', 'Shop A', 'Sản phẩm ' || n, 1000, '{}', 1 FROM generate_series(1, $1::int) n`, [MAX_WISHLIST_ITEMS]);
    await ctx.db.query(`
      INSERT INTO shopping.wishlist_items (user_id, product_id) SELECT 'buyer', 'many-' || n FROM generate_series(1, $1::int) n`,
    [MAX_WISHLIST_ITEMS]);
    const full = await call(buyer, 'PUT', '/me/wishlist/p-1');
    assert.equal(full.statusCode, 409);
    assert.equal(full.json().error.code, 'WISHLIST_FULL');
    // Sản phẩm đã có trong danh sách thì lưu lại không báo đầy.
    assert.equal((await call(buyer, 'PUT', '/me/wishlist/many-1')).statusCode, 204);
  });
});
