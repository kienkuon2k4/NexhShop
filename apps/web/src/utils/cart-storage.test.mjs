// Chạy: node --test src/utils/cart-storage.test.mjs  (Node ≥ 22.18 tự bỏ kiểu TypeScript)
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const cart = await import('./cart-storage.ts');

const product = (id, price = 100_000) => ({ id, slug: id, title: `SP ${id}`, price, stock: 10 });

describe('đọc giỏ hàng đã lưu', () => {
  test('rỗng, JSON hỏng hoặc không phải mảng: giỏ rỗng, không ném lỗi', () => {
    for (const raw of [null, '', '{', '"abc"', '{"productId":"a"}', 'null']) assert.deepEqual(cart.parseCart(raw), []);
  });

  test('bỏ dòng sai dạng, gộp trùng, kẹp số lượng trong [1, 999]', () => {
    const raw = JSON.stringify([
      { productId: 'a', quantity: 2, selectedVariant: 'Đỏ' },
      { productId: 'a', quantity: 5 },
      { productId: 'b', quantity: 0 },
      { productId: 'c', quantity: 5000 },
      { productId: 'd', quantity: 2.7 },
      { productId: '', quantity: 1 },
      { productId: 'e' },
      { productId: 'f', quantity: '3' },
      null,
      'x',
    ]);
    assert.deepEqual(cart.parseCart(raw), [
      { productId: 'a', quantity: 2, selectedVariant: 'Đỏ' },
      { productId: 'b', quantity: 1 },
      { productId: 'c', quantity: cart.MAX_LINE_QUANTITY },
      { productId: 'd', quantity: 2 },
    ]);
  });

  test('chỉ lưu id/số lượng: giá giả trong localStorage không có tác dụng', () => {
    const lines = cart.parseCart(JSON.stringify([{ productId: 'a', quantity: 1, price: 1 }]));
    assert.deepEqual(lines, [{ productId: 'a', quantity: 1 }]);
    const [item] = cart.resolveCart(lines, [product('a', 250_000)]);
    assert.equal(item.product.price, 250_000);
  });
});

describe('thao tác giỏ hàng', () => {
  test('thêm sản phẩm mới và cộng dồn sản phẩm đã có', () => {
    let lines = cart.addLine([], 'a');
    lines = cart.addLine(lines, 'b', 3);
    lines = cart.addLine(lines, 'a', 2);
    assert.deepEqual(lines, [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 3 }]);
  });

  test('cộng dồn không vượt quá giới hạn mỗi dòng', () => {
    const lines = cart.addLine([{ productId: 'a', quantity: 998 }], 'a', 5);
    assert.equal(lines[0].quantity, cart.MAX_LINE_QUANTITY);
  });

  test('đổi số lượng; số lượng < 1 thì bỏ khỏi giỏ', () => {
    const lines = [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }];
    assert.deepEqual(cart.setLineQuantity(lines, 'a', 4), [{ productId: 'a', quantity: 4 }, { productId: 'b', quantity: 1 }]);
    assert.deepEqual(cart.setLineQuantity(lines, 'a', 0), [{ productId: 'b', quantity: 1 }]);
    assert.deepEqual(cart.setLineQuantity(lines, 'a', Number.NaN), [{ productId: 'b', quantity: 1 }]);
  });

  test('không sửa mảng cũ (an toàn cho React)', () => {
    const lines = Object.freeze([Object.freeze({ productId: 'a', quantity: 1 })]);
    assert.doesNotThrow(() => cart.addLine(lines, 'a'));
    assert.doesNotThrow(() => cart.setLineQuantity(lines, 'a', 2));
    assert.equal(lines[0].quantity, 1);
  });

  test('ghép với danh mục: giữ thứ tự, ẩn sản phẩm đã ngừng bán', () => {
    const lines = [{ productId: 'b', quantity: 2 }, { productId: 'gone', quantity: 1 }, { productId: 'a', quantity: 1, selectedVariant: 'Size 41' }];
    const items = cart.resolveCart(lines, [product('a'), product('b')]);
    assert.deepEqual(items.map(item => [item.product.id, item.quantity, item.selectedVariant]), [['b', 2, undefined], ['a', 1, 'Size 41']]);
  });
});

describe('kho localStorage', () => {
  const store = new Map();
  let listeners;
  beforeEach(() => {
    store.clear();
    listeners = [];
    globalThis.window = {
      localStorage: {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
      },
      addEventListener: (type, fn) => listeners.push([type, fn]),
      removeEventListener: () => {},
    };
  });

  test('ghi rồi đọc lại; snapshot giữ nguyên tham chiếu khi dữ liệu không đổi', () => {
    let notified = 0;
    const unsubscribe = cart.subscribeCart(() => notified++);
    cart.writeCart(lines => cart.addLine(lines, 'a', 2));
    assert.equal(notified, 1);
    assert.deepEqual(JSON.parse(store.get(cart.CART_STORAGE_KEY)), [{ productId: 'a', quantity: 2 }]);
    const first = cart.getCartSnapshot();
    assert.equal(cart.getCartSnapshot(), first, 'useSyncExternalStore cần snapshot ổn định');
    unsubscribe();
  });

  test('xóa hết giỏ thì xóa luôn khóa trong localStorage', () => {
    cart.writeCart(lines => cart.addLine(lines, 'a'));
    cart.writeCart(() => []);
    assert.equal(store.has(cart.CART_STORAGE_KEY), false);
    assert.deepEqual(cart.getCartSnapshot(), []);
  });

  test('tab khác sửa giỏ (sự kiện storage) thì báo cho component', () => {
    let notified = 0;
    cart.subscribeCart(() => notified++);
    const [, onStorage] = listeners.find(([type]) => type === 'storage');
    onStorage({ key: 'khoa-khac' });
    onStorage({ key: cart.CART_STORAGE_KEY });
    assert.equal(notified, 1);
  });

  test('server render luôn thấy giỏ rỗng (không lệch hydration)', () => {
    assert.deepEqual(cart.getServerCartSnapshot(), []);
  });
});
