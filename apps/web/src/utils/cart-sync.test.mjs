// Chạy: node --test src/utils/cart-sync.test.mjs
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCartChanges, mergeCarts } from '@nextshop/contracts';

const { hasUnsentChanges, parseSync, syncCart } = await import('./cart-sync.ts');

const line = (productId, quantity = 1, variant) => ({ productId, quantity, ...(variant ? { variant } : {}) });

/** Trình duyệt giả (localStorage) và server giả giữ giỏ của từng tài khoản. */
let browser, server, calls, during;
const store = {
  readCart: () => browser.cart,
  writeCart: lines => { browser.cart = lines; },
  readSync: () => browser.sync,
  writeSync: sync => { browser.sync = sync; },
};
const apiFor = user => {
  const reply = async (name, next) => {
    calls.push(name);
    if (during) during();
    if (next) server[user] = next(server[user] ?? []);
    return { lines: server[user] ?? [] };
  };
  return {
    load: () => reply('load'),
    merge: lines => reply('merge', saved => mergeCarts(saved, lines)),
    change: changes => reply('change', saved => applyCartChanges(saved, changes)),
  };
};
const sync = user => syncCart(user, store, apiFor(user));

beforeEach(() => {
  browser = { cart: [], sync: null };
  server = {};
  calls = [];
  during = null;
});

describe('đồng bộ giỏ hàng với tài khoản', () => {
  test('khách: không gọi server, giỏ giữ nguyên', async () => {
    browser.cart = [line('a')];
    await sync(null);
    assert.deepEqual(calls, []);
    assert.deepEqual(browser.cart, [line('a')]);
  });

  test('đăng nhập: gộp giỏ khách vào giỏ tài khoản', async () => {
    browser.cart = [line('a', 1), line('giay', 1, 'Size 41')];
    server.u1 = [line('a', 3), line('b', 1)];
    await sync('u1');
    assert.deepEqual(calls, ['merge']);
    assert.deepEqual(browser.cart, [line('a', 3), line('b', 1), line('giay', 1, 'Size 41')]);
    assert.deepEqual(browser.sync, { owner: 'u1', lines: browser.cart });
    assert.equal(hasUnsentChanges(store, 'u1'), false);
  });

  test('thiết bị mới (giỏ trống): lấy giỏ của tài khoản về', async () => {
    server.u1 = [line('a', 2)];
    await sync('u1');
    assert.deepEqual(calls, ['load']);
    assert.deepEqual(browser.cart, [line('a', 2)]);
  });

  test('đổi giỏ rồi đồng bộ: chỉ gửi phần thay đổi, kể cả thay đổi từ lần mở trang trước', async () => {
    browser = { sync: { owner: 'u1', lines: [line('a', 1), line('b', 1)] }, cart: [line('a', 5)] };
    // Thiết bị khác vừa thêm c.
    server.u1 = [line('a', 1), line('b', 1), line('c', 1)];
    assert.equal(hasUnsentChanges(store, 'u1'), true);
    await sync('u1');
    assert.deepEqual(calls, ['change']);
    assert.deepEqual(server.u1, [line('a', 5), line('c', 1)]);
    assert.deepEqual(browser.cart, server.u1);
  });

  test('không có gì thay đổi: chỉ tải bản mới nhất của tài khoản', async () => {
    browser = { sync: { owner: 'u1', lines: [line('a')] }, cart: [line('a')] };
    server.u1 = [line('a', 4)];
    await sync('u1');
    assert.deepEqual(calls, ['load']);
    assert.deepEqual(browser.cart, [line('a', 4)]);
  });

  test('người dùng đổi giỏ trong lúc chờ server: thay đổi đó không bị mất', async () => {
    browser.cart = [line('a', 1)];
    during = () => { during = null; browser.cart = [line('a', 2), line('moi', 1)]; };
    await sync('u1');
    assert.deepEqual(browser.cart, [line('a', 2), line('moi', 1)]);
    assert.equal(hasUnsentChanges(store, 'u1'), true);
    await sync('u1');
    assert.deepEqual(server.u1, [line('a', 2), line('moi', 1)]);
    assert.equal(hasUnsentChanges(store, 'u1'), false);
  });

  test('đăng xuất: giỏ của tài khoản biến mất khỏi trình duyệt nhưng còn trên server', async () => {
    browser.cart = [line('a', 2)];
    await sync('u1');
    await sync(null);
    assert.deepEqual(browser, { cart: [], sync: null });
    assert.deepEqual(server.u1, [line('a', 2)]);
    await sync('u1');
    assert.deepEqual(browser.cart, [line('a', 2)]);
  });

  test('đăng nhập tài khoản khác: không gộp nhầm giỏ của người trước', async () => {
    browser = { sync: { owner: 'u1', lines: [line('a')] }, cart: [line('a'), line('b')] };
    server.u2 = [line('z')];
    await sync('u2');
    assert.deepEqual(server.u2, [line('z')]);
    assert.deepEqual(browser.cart, [line('z')]);
    assert.equal(browser.sync.owner, 'u2');
  });

  test('server lỗi: ném lỗi, giỏ trong trình duyệt giữ nguyên để gửi lại sau', async () => {
    browser.cart = [line('a')];
    const broken = { ...apiFor('u1'), merge: async () => { throw new Error('503'); } };
    await assert.rejects(syncCart('u1', store, broken));
    assert.deepEqual(browser, { cart: [line('a')], sync: null });
    assert.equal(hasUnsentChanges(store, 'u1'), true);
  });

  test('dữ liệu đồng bộ hỏng trong localStorage: coi như chưa đồng bộ', () => {
    for (const raw of [null, '', '{', '[]', '{"owner":""}', '{"owner":"u1"}']) assert.equal(parseSync(raw), null);
    assert.deepEqual(parseSync('{"owner":"u1","lines":[{"productId":"a","quantity":1},{"x":1}]}'),
      { owner: 'u1', lines: [line('a')] });
  });
});
