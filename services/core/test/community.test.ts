import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { ORDER_DELIVERED, PRODUCT_CHANGED, REVIEW_CREATED, REVIEW_REPLIED, type ReviewDto, type SellerReviewDto, type UserRole } from '@nextshop/contracts';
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
    const emitted = new Map(rows.map(row => [row.envelope.type, row.envelope.payload]));
    assert.equal(rows.length, 2);
    assert.deepEqual(emitted.get(PRODUCT_CHANGED), { productIds: ['p-ok'] });
    assert.deepEqual(emitted.get(REVIEW_CREATED), {
      reviewId: created.json().review.id, productTitle: 'Nồi chiên không dầu', productSlug: 'noi-chien', sellerId: 'seller',
      userName: 'Anh Mua', rating: 4, comment: review.comment,
    });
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

  const image = (id = randomUUID(), file = 'display.webp') => `/api/v1/media/files/${id}/${file}`;

  test('đánh giá kèm ảnh: chỉ nhận ảnh tải lên NextShop, tối đa 5; ảnh giữ nguyên qua hàng chờ duyệt', async () => {
    await deliver('p-ok');
    const send = (images: string[], comment = 'Hàng đẹp, đúng mô tả.') =>
      call(buyer, 'POST', '/catalog/products/p-ok/reviews', { rating: 5, comment, images });
    for (const bad of ['https://evil.test/a.jpg', image(undefined, 'thumb.webp'), '/api/v1/media/files/../../me', `x${image()}`, `${image()}?a`]) {
      assert.equal((await send([bad])).statusCode, 400, bad);
    }
    assert.equal((await send(Array.from({ length: 6 }, () => image()))).statusCode, 400);
    const [first, second] = [image(), image()];
    const flagged = await send([first, second, first], 'Hàng nhái nhưng đẹp');
    assert.equal(flagged.statusCode, 202);
    await call(admin, 'POST', `/admin/moderation/${flagged.json().entry.id}/approve`, {});
    const [published] = (await call(null, 'GET', '/catalog/products/p-ok/reviews')).json().reviews as ReviewDto[];
    assert.deepEqual(published.images, [first, second]);
    assert.equal(published.reply, null);
  });

  test('shop trả lời đánh giá: chỉ shop của sản phẩm; lần đầu báo người mua, sửa thì không; xóa được', async () => {
    await deliver('p-ok');
    const { review } = (await call(buyer, 'POST', '/catalog/products/p-ok/reviews', { rating: 2, comment: 'Giao hơi chậm.' })).json();
    const url = `/seller/reviews/${review.id}/reply`;
    const rival = await account('rival', 'SELLER');
    assert.equal((await call(rival, 'PUT', url, { content: 'Không phải hàng của tôi' })).statusCode, 404);
    assert.equal((await call(rival, 'GET', '/seller/reviews')).json().reviews.length, 0);
    assert.equal((await call(buyer, 'PUT', url, { content: 'Tự trả lời' })).statusCode, 403);
    assert.equal((await call(seller, 'PUT', url, { content: ' ' })).statusCode, 400);
    assert.equal((await call(seller, 'PUT', url, { content: 'Khách này lừa đảo' })).json().error.code, 'CONTENT_FLAGGED');

    const replies = async () => (await ctx.db.query<{ envelope: { payload: object } }>(
      `DELETE FROM messaging.outbox WHERE envelope->>'type' = $1 RETURNING envelope`, [REVIEW_REPLIED])).rows.map(row => row.envelope.payload);
    assert.equal((await call(seller, 'PUT', url, { content: 'Shop xin lỗi, sẽ gửi nhanh hơn.' })).statusCode, 200);
    assert.deepEqual(await replies(), [{
      reviewId: review.id, productTitle: 'Nồi chiên không dầu', productSlug: 'noi-chien', buyerId: 'buyer', shopName: 'Shop Test',
      reply: 'Shop xin lỗi, sẽ gửi nhanh hơn.',
    }]);
    await call(seller, 'PUT', url, { content: 'Shop xin lỗi bạn.' });
    assert.deepEqual(await replies(), []);
    const [shown] = (await call(null, 'GET', '/catalog/products/p-ok/reviews')).json().reviews as ReviewDto[];
    assert.equal(shown.reply!.content, 'Shop xin lỗi bạn.');
    const [mine] = (await call(seller, 'GET', '/seller/reviews')).json().reviews as SellerReviewDto[];
    assert.deepEqual([mine.id, mine.product.title, mine.product.slug], [review.id, 'Nồi chiên không dầu', 'noi-chien']);
    assert.equal((await call(rival, 'DELETE', url)).statusCode, 404);
    assert.equal((await call(seller, 'DELETE', url)).json().review.reply, null);
  });
});
