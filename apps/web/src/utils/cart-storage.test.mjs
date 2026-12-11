// Chạy: node --test src/utils/cart-storage.test.mjs  (Node ≥ 22.18 tự bỏ kiểu TypeScript)
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const cart = await import('./cart-storage.ts');

const product = (id, price = 100_000) => ({ id, slug: id, title: `SP ${id}`, price, stock: 10 });
const catalog = (...products) => new Map(products.map(entry => [entry.id, entry]));
const ref = (productId, variant) => ({ productId, ...(variant ? { variant } : {}) });

describe('đọc giỏ hàng đã lưu', () => {
  test('rỗng, JSON hỏng hoặc không phải mảng: giỏ rỗng, không ném lỗi', () => {
    for (const raw of [null, '', '{', '"abc"', '{"productId":"a"}', 'null']) assert.deepEqual(cart.parseCart(raw), []);
  });

  test('bỏ dòng sai dạng, gộp trùng, kẹp số lượng trong [1, 999]; đọc được giỏ lưu từ bản cũ', () => {
    const raw = JSON.stringify([
      { productId: 'a', quantity: 2, selectedVariant: 'Đỏ' },
      { productId: 'a', quantity: 5 },
      { productId: 'a', quantity: 9, variant: 'Đỏ' },
      { productId: 'b', quantity: 0 },
      { productId: 'c', quantity: 5000 },
      { productId: 'd', quantity: 2.7 },
      { productId: '', quantity: 1 },
      { productId: 'e' },
      { productId: 'f', quantity: '3' },
      { productId: 'g', quantity: 1, variant: 5 },
      null,
      'x',
    ]);
    assert.deepEqual(cart.parseCart(raw), [
      { productId: 'a', quantity: 2, variant: 'Đỏ' },
      { productId: 'a', quantity: 5 },
      { productId: 'b', quantity: 1 },
      { productId: 'c', quantity: cart.MAX_LINE_QUANTITY },
      { productId: 'd', quantity: 2 },
    ]);
  });

  test('chỉ lưu id/phân loại/số lượng: giá giả trong localStorage không có tác dụng', () => {
    const lines = cart.parseCart(JSON.stringify([{ productId: 'a', quantity: 1, price: 1 }]));
    assert.deepEqual(lines, [{ productId: 'a', quantity: 1 }]);
    const [item] = cart.resolveCart(lines, catalog(product('a', 250_000)));
    assert.equal(item.product.price, 250_000);
  });

  test('giỏ dài quá thì cắt ở số dòng tối đa của một lần đặt hàng', () => {
    const raw = JSON.stringify(Array.from({ length: 80 }, (_, index) => ({ productId: `p${index}`, quantity: 1 })));
    assert.equal(cart.parseCart(raw).length, cart.MAX_CART_LINES);
  });
});

describe('thao tác giỏ hàng', () => {
  test('thêm sản phẩm mới và cộng dồn sản phẩm đã có', () => {
    let lines = cart.addLine([], ref('a'));
    lines = cart.addLine(lines, ref('b'), 3);
    lines = cart.addLine(lines, ref('a'), 2);
    assert.deepEqual(lines, [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 3 }]);
  });

  test('mỗi phân loại là một dòng; chỉ cộng dồn cùng phân loại', () => {
    let lines = cart.addLine([], ref('giay', 'Size 41'));
    lines = cart.addLine(lines, ref('giay', 'Size 42'), 2);
    lines = cart.addLine(lines, ref('giay', 'Size 41'));
    assert.deepEqual(lines, [
      { productId: 'giay', variant: 'Size 41', quantity: 2 }, { productId: 'giay', variant: 'Size 42', quantity: 2 },
    ]);
    assert.deepEqual(cart.setLineQuantity(lines, ref('giay', 'Size 42'), 5)[0].quantity, 2);
    assert.deepEqual(cart.removeLine(lines, ref('giay', 'Size 41')), [lines[1]]);
    // Dòng không có trong giỏ: không đổi gì.
    assert.equal(cart.removeLine(lines, ref('giay')), lines);
    assert.equal(cart.setLineQuantity(lines, ref('giay'), 3), lines);
  });

  test('đổi phân loại trong giỏ: giữ vị trí, trùng phân loại đã có thì gộp', () => {
    const lines = [{ productId: 'giay', quantity: 1 }, { productId: 'a', quantity: 1 }, { productId: 'giay', variant: 'Size 41', quantity: 2 }];
    assert.deepEqual(cart.setLineVariant(lines, ref('giay'), 'Size 42'),
      [{ productId: 'giay', variant: 'Size 42', quantity: 1 }, lines[1], lines[2]]);
    assert.deepEqual(cart.setLineVariant(lines, ref('giay'), 'Size 41'),
      [{ productId: 'giay', variant: 'Size 41', quantity: 3 }, lines[1]]);
    assert.equal(cart.setLineVariant(lines, ref('giay', 'Size 41'), 'Size 41'), lines);
    assert.equal(cart.setLineVariant(lines, ref('khong-co'), 'Size 41'), lines);
  });

  test('cộng dồn không vượt quá giới hạn mỗi dòng; giỏ đầy thì không thêm dòng mới', () => {
    const lines = cart.addLine([{ productId: 'a', quantity: 998 }], ref('a'), 5);
    assert.equal(lines[0].quantity, cart.MAX_LINE_QUANTITY);
    const full = Array.from({ length: cart.MAX_CART_LINES }, (_, index) => ({ productId: `p${index}`, quantity: 1 }));
    assert.equal(cart.addLine(full, ref('moi')).length, cart.MAX_CART_LINES);
    assert.equal(cart.addLine(full, ref('p0'))[0].quantity, 2);
  });

  test('đổi số lượng; số lượng < 1 thì bỏ khỏi giỏ', () => {
    const lines = [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }];
    assert.deepEqual(cart.setLineQuantity(lines, ref('a'), 4), [{ productId: 'a', quantity: 4 }, { productId: 'b', quantity: 1 }]);
    assert.deepEqual(cart.setLineQuantity(lines, ref('a'), 0), [{ productId: 'b', quantity: 1 }]);
    assert.deepEqual(cart.setLineQuantity(lines, ref('a'), Number.NaN), [{ productId: 'b', quantity: 1 }]);
  });

  test('không sửa mảng cũ (an toàn cho React)', () => {
    const lines = Object.freeze([Object.freeze({ productId: 'a', quantity: 1 })]);
    assert.doesNotThrow(() => cart.addLine(lines, ref('a')));
    assert.doesNotThrow(() => cart.setLineQuantity(lines, ref('a'), 2));
    assert.doesNotThrow(() => cart.setLineVariant(lines, ref('a'), 'Đỏ'));
    assert.equal(lines[0].quantity, 1);
  });

  test('ghép với danh mục: giữ thứ tự, ẩn sản phẩm đã ngừng bán', () => {
    const lines = [{ productId: 'b', quantity: 2 }, { productId: 'gone', quantity: 1 }, { productId: 'a', quantity: 1, variant: 'Size 41' }];
    const items = cart.resolveCart(lines, catalog(product('a'), product('b')));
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
    cart.writeCart(lines => cart.addLine(lines, ref('a'), 2));
    assert.equal(notified, 1);
    cart.writeCart(lines => lines);
    assert.equal(notified, 1, 'giỏ không đổi thì không báo');
    assert.deepEqual(JSON.parse(store.get(cart.CART_STORAGE_KEY)), [{ productId: 'a', quantity: 2 }]);
    const first = cart.getCartSnapshot();
    assert.equal(cart.getCartSnapshot(), first, 'useSyncExternalStore cần snapshot ổn định');
    unsubscribe();
  });

  test('xóa hết giỏ thì xóa luôn khóa trong localStorage', () => {
    cart.writeCart(lines => cart.addLine(lines, ref('a')));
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
