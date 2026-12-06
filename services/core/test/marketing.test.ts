import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import {
  CHECKOUT_REQUESTED, FLASH_SALE_ENDED, FLASH_SALE_SLOTS, FLASH_SALE_STARTED, STOCK_RESERVED, type UserRole,
} from '@nextshop/contracts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext();
});
after(async () => { await ctx.close(); });

let admin: Session, shopA: Session, shopB: Session, buyer: Session;

const account = (id: string, role: UserRole): Promise<Session> => ctx.signIn(id, role);

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const product = (extra: object = {}) => ({
  title: 'Nồi chiên thử nghiệm', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 20, ...extra,
});

/** Người mua đặt hàng: kho trả về các shop đã giữ hàng, hoặc lỗi nếu từ chối. */
const checkout = async (items: object[], extra: { voucherCode?: string } = {}) => {
  const reply = await ctx.reserve('buyer', items, extra);
  return reply.type === STOCK_RESERVED ? { shops: reply.payload.shops, error: null } : { shops: [], error: reply.payload };
};

const productOf = async (id: string) =>
  (await call(null, 'GET', '/catalog/products')).json().products.find((p: { id: string }) => p.id === id);

beforeEach(async () => {
  await ctx.reset();
  admin = await account('admin', 'ADMIN');
  shopA = await account('shop-a', 'SELLER');
  shopB = await account('shop-b', 'SELLER');
  buyer = await account('buyer', 'CUSTOMER');
  await createShop(ctx.db, { sellerId: 'shop-a', shopName: 'Shop A', category: 'giadung' });
  await createShop(ctx.db, { sellerId: 'shop-b', shopName: 'Shop B', category: 'thoitrang' });
  await call(shopA, 'PUT', '/catalog/products/p-a', product());
  await call(shopB, 'PUT', '/catalog/products/p-b', product({ price: 300_000 }));
});

describe('voucher của shop', () => {
  test('tạo, chặn mã trùng, chỉ giảm cho shop phát hành và tạm dừng được', async () => {
    const voucher = { code: 'shopa20k', title: 'Giảm 20k', discountType: 'FIXED', discountValue: 20_000, minOrderValue: 50_000 };
    assert.equal((await call(buyer, 'POST', '/seller/vouchers', voucher)).statusCode, 403);
    assert.equal((await call(shopA, 'POST', '/seller/vouchers', { ...voucher, discountType: 'PERCENT', discountValue: 95 }))
      .statusCode, 400);
    const created = await call(shopA, 'POST', '/seller/vouchers', voucher);
    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().voucher.code, 'SHOPA20K');
    assert.equal(created.json().voucher.shopName, 'Shop A');
    assert.equal((await call(shopB, 'POST', '/seller/vouchers', voucher)).json().error.code, 'VOUCHER_CODE_TAKEN');
    assert.equal((await call(shopB, 'GET', '/seller/vouchers')).json().vouchers.length, 0);

    const codes = (await call(null, 'GET', '/vouchers')).json().vouchers.map((v: { code: string }) => v.code);
    assert.ok(codes.includes('SHOPA20K'));

    // Giỏ hai shop: chỉ đơn của shop A được giảm.
    const { shops } = await checkout([{ productId: 'p-a', quantity: 1 }, { productId: 'p-b', quantity: 1 }],
      { voucherCode: 'SHOPA20K' });
    assert.equal(shops.find(shop => shop.sellerId === 'shop-a')!.discount, 20_000);
    assert.equal(shops.find(shop => shop.sellerId === 'shop-b')!.discount, 0);

    assert.equal((await call(shopB, 'POST', '/seller/vouchers/SHOPA20K/status', { status: 'PAUSED' })).statusCode, 404);
    const paused = await call(shopA, 'POST', '/seller/vouchers/SHOPA20K/status', { status: 'PAUSED' });
    assert.equal(paused.json().voucher.status, 'PAUSED');
    assert.equal(paused.json().voucher.usedCount, 1);
    assert.equal((await checkout([{ productId: 'p-a', quantity: 1 }], { voucherCode: 'SHOPA20K' })).error?.code,
      'VOUCHER_INVALID');
  });
});

describe('flash sale', () => {
  const request = (extra: object = {}) => ({
    productId: 'p-a', slotName: FLASH_SALE_SLOTS[0], discountPercent: 20, quantityCommitted: 3, ...extra,
  });

  test('đăng ký, duyệt, bán hết suất thì về giá thường', async () => {
    assert.equal((await call(shopB, 'POST', '/seller/flash-sales', request())).statusCode, 404);
    assert.equal((await call(shopA, 'POST', '/seller/flash-sales', request({ quantityCommitted: 999 }))).json().error.code,
      'NOT_ENOUGH_STOCK');
    const { flashSale } = (await call(shopA, 'POST', '/seller/flash-sales', request())).json();
    assert.equal(flashSale.flashPrice, 80_000);
    assert.equal(flashSale.status, 'PENDING');
    assert.equal((await call(shopA, 'POST', '/seller/flash-sales', request())).json().error.code, 'FLASH_SALE_PENDING');
    assert.equal((await call(shopA, 'POST', `/admin/flash-sales/${flashSale.id}/approve`)).statusCode, 403);

    // Người bán đổi giá trước khi duyệt: giá flash sale tính lại theo đúng % đã đăng ký.
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ price: 120_000 }));
    const approved = (await call(admin, 'POST', `/admin/flash-sales/${flashSale.id}/approve`)).json().flashSale;
    assert.equal(approved.status, 'APPROVED');
    assert.equal(approved.flashPrice, 96_000);
    let live = await productOf('p-a');
    assert.equal(live.flashSalePrice, 96_000);
    assert.equal(live.flashSaleSlot, FLASH_SALE_SLOTS[0]);
    assert.equal(live.flashSaleRemaining, 3);
    // Ordering nhận số suất để chặn trước lúc cao điểm.
    const { rows: [started] } = await ctx.db.query(`SELECT envelope FROM messaging.outbox WHERE envelope->>'type' = $1`,
      [FLASH_SALE_STARTED]);
    assert.equal(started.envelope.payload.quota, 3);
    assert.equal(started.envelope.payload.productId, 'p-a');

    // Người bán sửa sản phẩm không làm mất flash sale.
    await call(shopA, 'PUT', '/catalog/products/p-a', product({ price: 120_000, title: 'Nồi chiên mới' }));
    assert.equal((await productOf('p-a')).flashSalePrice, 96_000);

    assert.equal((await checkout([{ productId: 'p-a', quantity: 4 }])).error?.code, 'FLASH_SALE_LIMIT');
    const [first] = (await checkout([{ productId: 'p-a', quantity: 2 }])).shops;
    assert.equal(first.lines[0].unitPrice, 96_000);
    assert.equal((await productOf('p-a')).flashSaleRemaining, 1);
    const last = await ctx.deliver(CHECKOUT_REQUESTED, {
      checkoutId: randomUUID(), buyerId: 'buyer', items: [{ productId: 'p-a', quantity: 1 }], requestedAt: new Date().toISOString(),
    });
    const endedEvent = last.find(event => event.type === FLASH_SALE_ENDED);
    assert.equal(endedEvent?.payload.productId, 'p-a');
    assert.ok(Date.parse(String(endedEvent?.payload.endedAt)) > Date.parse(started.envelope.payload.startedAt));

    live = await productOf('p-a');
    assert.equal(live.isFlashSale, false);
    const [ended] = (await call(shopA, 'GET', '/seller/flash-sales')).json().flashSales;
    assert.equal(ended.status, 'ENDED');
    assert.equal(ended.soldCount, 3);
    const [after] = (await checkout([{ productId: 'p-a', quantity: 1 }])).shops;
    assert.equal(after.lines[0].unitPrice, 120_000);
  });

  test('từ chối, dừng flash sale đang chạy', async () => {
    const first = (await call(shopA, 'POST', '/seller/flash-sales', request())).json().flashSale;
    const rejected = await call(admin, 'POST', `/admin/flash-sales/${first.id}/reject`, { reason: 'Giảm chưa đủ sâu' });
    assert.equal(rejected.json().flashSale.rejectReason, 'Giảm chưa đủ sâu');
    assert.equal((await call(admin, 'POST', `/admin/flash-sales/${first.id}/approve`)).statusCode, 409);
    assert.equal((await productOf('p-a')).isFlashSale, false);

    const second = (await call(shopA, 'POST', '/seller/flash-sales', request({ discountPercent: 30 }))).json().flashSale;
    await call(admin, 'POST', `/admin/flash-sales/${second.id}/approve`);
    assert.equal((await productOf('p-a')).flashSalePrice, 70_000);
    assert.equal((await call(admin, 'POST', `/admin/flash-sales/${second.id}/end`)).json().flashSale.status, 'ENDED');
    assert.equal((await productOf('p-a')).isFlashSale, false);
    assert.equal((await call(admin, 'GET', '/admin/flash-sales')).json().flashSales.length, 2);
  });
});

describe('đẩy top', () => {
  test('bật, tạm dừng chiến dịch và gắn nhãn tài trợ', async () => {
    assert.equal((await call(shopB, 'PUT', '/seller/boosts/p-a', { budgetDaily: 50_000 })).statusCode, 404);
    assert.equal((await call(shopA, 'PUT', '/seller/boosts/p-a', { budgetDaily: 500 })).statusCode, 400);
    const boost = (await call(shopA, 'PUT', '/seller/boosts/p-a', { budgetDaily: 50_000 })).json().boost;
    assert.equal(boost.status, 'ACTIVE');
    assert.equal(boost.productTitle, 'Nồi chiên thử nghiệm');
    assert.equal((await productOf('p-a')).isSponsored, true);

    await call(shopA, 'PUT', '/seller/boosts/p-a', { budgetDaily: 80_000, status: 'PAUSED' });
    assert.equal((await productOf('p-a')).isSponsored, false);
    const all = (await call(admin, 'GET', '/admin/boosts')).json().boosts;
    assert.deepEqual(all.map((b: { budgetDaily: number; status: string }) => [b.budgetDaily, b.status]), [[80_000, 'PAUSED']]);
  });
});

describe('phí sàn', () => {
  test('chỉ quản trị viên đổi được tỉ lệ phí sàn', async () => {
    assert.equal((await call(null, 'GET', '/finance/commission')).json().rate, 8);
    assert.equal((await call(shopA, 'PUT', '/admin/finance/commission', { rate: 1 })).statusCode, 403);
    assert.equal((await call(admin, 'PUT', '/admin/finance/commission', { rate: 7.25 })).statusCode, 400);
    assert.equal((await call(admin, 'PUT', '/admin/finance/commission', { rate: 10.5 })).json().rate, 10.5);
    assert.equal((await call(null, 'GET', '/finance/commission')).json().rate, 10.5);
  });
});
