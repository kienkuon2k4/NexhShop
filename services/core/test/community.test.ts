import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { ORDER_DELIVERED, PRODUCT_CHANGED, type UserRole } from '@nextshop/contracts';
import { createShop } from '../src/modules/shops/repository.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext();
});
after(async () => { await ctx.close(); });

let admin: Session, seller: Session, buyer: Session, otherBuyer: Session;

const account = (id: string, role: UserRole): Promise<Session> => ctx.signIn(id, role);

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const product = (extra: object = {}) => ({
  title: 'Nồi chiên không dầu', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 10,
  fullDescription: 'Nồi chiên dung tích lớn.', bulletPoints: ['Bền'], ...extra,
});

const catalogIds = async () =>
  (await call(null, 'GET', '/catalog/products')).json().products.map((p: { id: string }) => p.id);

beforeEach(async () => {
  await ctx.reset();
  admin = await account('admin', 'ADMIN');
  seller = await account('seller', 'SELLER');
  buyer = await account('buyer', 'CUSTOMER');
  otherBuyer = await account('buyer-2', 'CUSTOMER');
  await createShop(ctx.db, { sellerId: 'seller', shopName: 'Shop Test', category: 'giadung' });
  assert.equal((await call(seller, 'PUT', '/catalog/products/p-ok', product())).statusCode, 200);
});

describe('kiểm duyệt sản phẩm', () => {
  test('nội dung bị gắn cờ chờ duyệt, duyệt thì đăng dưới tên người bán', async () => {
    const flagged = await call(seller, 'PUT', '/catalog/products/p-bad', product({ fullDescription: 'Hàng giả loại 1' }));
    assert.equal(flagged.statusCode, 202);
    assert.equal(flagged.json().entry.action, 'create');
    assert.ok(flagged.json().entry.categories.includes('fraud'));
    assert.ok(!(await catalogIds()).includes('p-bad'));
    assert.equal((await call(seller, 'PUT', '/catalog/products/p-bad', product({ title: 'Hàng giả khác' }))).json().error.code,
      'MODERATION_PENDING');

    const mine = (await call(seller, 'GET', '/seller/moderation')).json().entries;
    assert.equal(mine.length, 1);
    assert.equal((await call(buyer, 'GET', '/admin/moderation')).statusCode, 403);

    const { entries } = (await call(admin, 'GET', '/admin/moderation')).json();
    assert.equal(entries[0].submittedByName, 'Tài khoản seller');
    assert.equal((await call(admin, 'POST', `/admin/moderation/${entries[0].id}/reject`, {})).statusCode, 400);
    const approved = await call(admin, 'POST', `/admin/moderation/${entries[0].id}/approve`, {});
    assert.equal(approved.json().entry.status, 'APPROVED');
    assert.equal(approved.json().entry.decidedByName, 'Tài khoản admin');
    assert.equal((await call(admin, 'POST', `/admin/moderation/${entries[0].id}/approve`, {})).statusCode, 409);

    const published = (await call(null, 'GET', '/catalog/products')).json().products.find((p: { id: string }) => p.id === 'p-bad');
    assert.equal(published.sellerId, 'seller');
    assert.equal(published.shopName, 'Shop Test');
  });

  test('sửa bị gắn cờ giữ nguyên bản cũ; từ chối kèm lý do; không xếp hàng nội dung không được sửa', async () => {
    const other = await account('seller-2', 'SELLER');
    await createShop(ctx.db, { sellerId: 'seller-2', shopName: 'Shop Khác', category: 'giadung' });
    assert.equal((await call(other, 'PUT', '/catalog/products/p-ok', product({ title: 'Ma túy' }))).statusCode, 403);

    const edit = await call(seller, 'PUT', '/catalog/products/p-ok', product({ title: 'Nồi chiên bạo lực' }));
    assert.equal(edit.statusCode, 202);
    assert.equal(edit.json().entry.action, 'edit');
    const live = (await call(null, 'GET', '/catalog/products')).json().products.find((p: { id: string }) => p.id === 'p-ok');
    assert.equal(live.title, 'Nồi chiên không dầu');

    const rejected = await call(admin, 'POST', `/admin/moderation/${edit.json().entry.id}/reject`, { reason: 'Nội dung bạo lực' });
    assert.equal(rejected.json().entry.reason, 'Nội dung bạo lực');
    // Hết bản chờ duyệt thì gửi lại được.
    assert.equal((await call(seller, 'PUT', '/catalog/products/p-ok', product({ title: 'Nồi chiên mới' }))).statusCode, 200);
  });

  test('áp dụng thất bại thì mục trở lại chờ duyệt', async () => {
    const edit = await call(seller, 'PUT', '/catalog/products/p-ok', product({ title: 'Súng nước đồ chơi' }));
    await call(seller, 'DELETE', '/catalog/products/p-ok');
    const res = await call(admin, 'POST', `/admin/moderation/${edit.json().entry.id}/approve`, {});
    assert.equal(res.json().error.code, 'PRODUCT_DELETED');
    const [entry] = (await call(admin, 'GET', '/admin/moderation')).json().entries;
    assert.equal(entry.status, 'PENDING');
  });

  test('quản trị viên sửa trực tiếp, không qua hàng đợi', async () => {
    const res = await call(admin, 'PUT', '/catalog/products/p-ok', product({ title: 'Nồi chiên hàng giả' }));
    assert.equal(res.statusCode, 200);
  });
});

describe('đánh giá', () => {
  // Service ordering báo đơn đã giao thành công (sự kiện order.delivered).
  async function deliver(productId: string) {
    await ctx.deliver(ORDER_DELIVERED, { orderId: `ord-${randomUUID()}`, buyerId: 'buyer', productIds: [productId] });
  }

  test('chỉ người đã nhận hàng đánh giá được, mỗi người một lần', async () => {
    const review = { rating: 4, comment: 'Nồi chiên tốt, giao nhanh.' };
    assert.equal((await call(null, 'POST', '/catalog/products/p-ok/reviews', review)).statusCode, 401);
    assert.equal((await call(buyer, 'POST', '/catalog/products/p-ok/reviews', review)).json().error.code, 'NOT_PURCHASED');
    await deliver('p-ok');
    assert.equal((await call(buyer, 'POST', '/catalog/products/p-ok/reviews', { rating: 6, comment: 'ok ok ok' })).statusCode, 400);

    await ctx.db.query(`DELETE FROM messaging.outbox`);
    const created = await call(buyer, 'POST', '/catalog/products/p-ok/reviews', { ...review, reviewerName: 'Anh Mua' });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().review.userName, 'Anh Mua');
    // Điểm đánh giá nằm trong index tìm kiếm: có đánh giá mới thì báo service search.
    const { rows } = await ctx.db.query<{ envelope: { type: string; payload: object } }>(`SELECT envelope FROM messaging.outbox`);
    assert.deepEqual(rows.map(row => [row.envelope.type, row.envelope.payload]), [[PRODUCT_CHANGED, { productIds: ['p-ok'] }]]);
    assert.equal((await call(buyer, 'POST', '/catalog/products/p-ok/reviews', review)).json().error.code, 'ALREADY_REVIEWED');
    assert.equal((await call(otherBuyer, 'POST', '/catalog/products/p-ok/reviews', review)).json().error.code, 'NOT_PURCHASED');

    const reviews = (await call(null, 'GET', '/catalog/products/p-ok/reviews')).json().reviews;
    assert.deepEqual(reviews.map((r: { rating: number; userId: string }) => [r.rating, r.userId]), [[4, 'buyer']]);
    assert.deepEqual((await call(null, 'GET', '/reviews/summary')).json().summaries,
      [{ productId: 'p-ok', count: 1, average: 4 }]);
  });

  test('đánh giá bị gắn cờ chờ duyệt rồi mới hiện', async () => {
    await deliver('p-ok');
    const flagged = await call(buyer, 'POST', '/catalog/products/p-ok/reviews', { rating: 1, comment: 'Shop lừa đảo, hàng nhái' });
    assert.equal(flagged.statusCode, 202);
    assert.equal((await call(null, 'GET', '/catalog/products/p-ok/reviews')).json().reviews.length, 0);
    assert.equal((await call(buyer, 'POST', '/catalog/products/p-ok/reviews', { rating: 5, comment: 'Đổi ý, rất tốt' }))
      .json().error.code, 'MODERATION_PENDING');
    await call(admin, 'POST', `/admin/moderation/${flagged.json().entry.id}/approve`, {});
    const [review] = (await call(null, 'GET', '/catalog/products/p-ok/reviews')).json().reviews;
    assert.equal(review.comment, 'Shop lừa đảo, hàng nhái');
  });
});
