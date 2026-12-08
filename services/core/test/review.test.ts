import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { PRODUCT_REVIEW_REQUESTED, type ContentCheck } from '@nextshop/contracts';
import { withTransaction } from '../src/data/db.ts';
import { productReviewHandlers } from '../src/modules/catalog/review.ts';
import { ModerationUnavailableError, type Content } from '../src/modules/moderation/checker.ts';
import { createShop } from '../src/modules/shops/repository.ts';
import { serviceUnavailable } from '../src/http/errors.ts';
import { createTestContext, type Session, type TestContext } from './helpers.ts';

let ctx: TestContext;
before(async () => {
  ctx = await createTestContext({ aiReview: true });
});
after(async () => { await ctx.close(); });

let admin: Session, seller: Session;

const call = (who: Session | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  ctx.app.inject({ method, url, payload, headers: who?.headers });

const product = (extra: object = {}) => ({
  title: 'Nồi chiên không dầu', slug: 'noi-chien', category: 'giadung', price: 100_000, stockQuantity: 10,
  fullDescription: 'Nồi chiên dung tích lớn.', bulletPoints: ['Bền'], ...extra,
});

/** AI giả: trả kết quả đặt trước (hoặc ném lỗi), ghi lại nội dung đã nhận. */
let verdict: ContentCheck | Error = { flagged: false, categories: [] };
const seen: Content[] = [];
const handler = productReviewHandlers(async content => {
  seen.push(content);
  if (verdict instanceof Error) throw verdict;
  return verdict;
}, { warn: () => {}, info: () => {} })[PRODUCT_REVIEW_REQUESTED];

/** Lấy các yêu cầu kiểm duyệt trong outbox rồi giao cho consumer `core.review` như RabbitMQ. */
async function runReviews() {
  const { rows } = await ctx.db.query<{ envelope: { type: string; payload: object } }>(`
    DELETE FROM messaging.outbox WHERE envelope->>'type' = $1 RETURNING envelope`, [PRODUCT_REVIEW_REQUESTED]);
  for (const { envelope } of rows) await deliverReview(envelope.payload);
  return rows.length;
}

const deliverReview = (payload: object) => withTransaction(ctx.db, client => handler({
  id: randomUUID(), type: PRODUCT_REVIEW_REQUESTED, version: 1, occurredAt: new Date().toISOString(), producer: 'test', payload,
}, client));

const live = async (id: string) =>
  (await call(null, 'GET', '/catalog/products')).json().products.find((p: { id: string }) => p.id === id);

const versions = async (id: string, who: Session = seller) =>
  (await call(who, 'GET', `/catalog/products/${id}/versions`)).json();

beforeEach(async () => {
  await ctx.reset();
  verdict = { flagged: false, categories: [] };
  seen.length = 0;
  admin = await ctx.signIn('admin', 'ADMIN');
  seller = await ctx.signIn('seller', 'SELLER');
  await createShop(ctx.db, { sellerId: 'seller', shopName: 'Shop Test', category: 'giadung' });
});

describe('kiểm duyệt AI chạy nền', () => {
  test('nội dung qua bộ từ khóa được đăng ngay, AI kiểm sau (cả ảnh); không gắn cờ thì giữ nguyên', async () => {
    const created = await call(seller, 'PUT', '/catalog/products/p-1',
      product({ image: '/api/v1/media/files/x/display.webp', gallery: ['https://cdn.test/a.jpg'] }));
    assert.equal(created.statusCode, 200);
    assert.ok(await live('p-1'));
    assert.deepEqual((await versions('p-1')).versions.map((v: { review: string }) => v.review), ['CHECKING']);

    assert.equal(await runReviews(), 1);
    assert.deepEqual(seen[0].images, ['/api/v1/media/files/x/display.webp', 'https://cdn.test/a.jpg']);
    assert.match(seen[0].text, /Nồi chiên không dầu/);
    const [v1] = (await versions('p-1')).versions;
    assert.equal(v1.review, 'PASSED');
    assert.equal(v1.live, true);
  });

  test('AI gắn cờ bản sửa: sản phẩm quay về phiên bản sạch trước (giữ tồn kho), bản sửa chờ quản trị viên', async () => {
    await call(seller, 'PUT', '/catalog/products/p-1', product());
    await runReviews();
    await call(seller, 'POST', '/catalog/products/p-1/stock', { delta: 5 });
    assert.equal((await call(seller, 'PUT', '/catalog/products/p-1', product({ title: 'Nồi chiên mới', price: 90_000 }))).statusCode, 200);
    assert.equal((await live('p-1')).title, 'Nồi chiên mới');

    verdict = { flagged: true, categories: ['sexual'] };
    await runReviews();
    const reverted = await live('p-1');
    assert.equal(reverted.title, 'Nồi chiên không dầu');
    assert.equal(reverted.price, 100_000);
    assert.equal(reverted.stockQuantity, 15);
    const history = (await versions('p-1')).versions;
    assert.deepEqual(history.map((v: { version: number; review: string; live: boolean }) => [v.version, v.review, v.live]),
      [[2, 'FLAGGED', false], [1, 'PASSED', true]]);
    assert.deepEqual(history[0].categories, ['sexual']);

    const [entry] = (await call(seller, 'GET', '/seller/moderation')).json().entries;
    assert.equal(entry.action, 'edit');
    assert.equal(entry.payload.title, 'Nồi chiên mới');
    // Quản trị viên duyệt: bản sửa được đăng thành phiên bản mới, không bị AI kiểm lại.
    const approved = await call(admin, 'POST', `/admin/moderation/${entry.id}/approve`, {});
    assert.equal(approved.statusCode, 200, approved.body);
    assert.equal((await live('p-1')).title, 'Nồi chiên mới');
    assert.equal(await runReviews(), 0);
    assert.deepEqual((await versions('p-1', admin)).versions.map((v: { review: string }) => v.review), ['SKIPPED', 'FLAGGED', 'PASSED']);
  });

  test('sản phẩm mới bị AI gắn cờ thì ẩn (không bán, không tìm thấy) cho đến khi được duyệt', async () => {
    await call(seller, 'PUT', '/catalog/products/p-new', product({ title: 'Áo thun' }));
    verdict = { flagged: true, categories: ['violence'] };
    await runReviews();
    assert.equal(await live('p-new'), undefined);
    assert.equal((await versions('p-new')).hidden, true);
    assert.equal((await ctx.reserve('buyer', [{ productId: 'p-new', quantity: 1 }])).payload.code, 'PRODUCT_UNAVAILABLE');
    const search = (await ctx.app.inject({
      method: 'POST', url: '/internal/catalog/search-documents', payload: { ids: ['p-new'] },
      headers: { 'x-internal-key': ctx.config.internalApiKey },
    })).json();
    assert.deepEqual(search.products, []);

    const [entry] = (await call(admin, 'GET', '/admin/moderation')).json().entries;
    assert.equal(entry.action, 'create');
    await call(admin, 'POST', `/admin/moderation/${entry.id}/approve`, {});
    assert.equal((await live('p-new')).title, 'Áo thun');
  });

  test('phiên bản bị thay trước khi kiểm thì bỏ qua; chỉ phiên bản đang hiển thị bị gỡ', async () => {
    await call(seller, 'PUT', '/catalog/products/p-1', product());
    const [first] = (await ctx.db.query(`SELECT envelope FROM messaging.outbox WHERE envelope->>'type' = $1`,
      [PRODUCT_REVIEW_REQUESTED])).rows;
    await call(seller, 'PUT', '/catalog/products/p-1', product({ title: 'Nồi chiên bản 2' }));
    verdict = { flagged: true, categories: ['hate'] };
    await deliverReview(first.envelope.payload);
    assert.equal(seen.length, 0);
    assert.deepEqual((await versions('p-1')).versions.map((v: { review: string }) => v.review), ['CHECKING', 'SUPERSEDED']);

    // Bản 2 bị gắn cờ, không có phiên bản sạch để quay về: ẩn sản phẩm.
    await runReviews();
    assert.equal(await live('p-1'), undefined);
  });

  test('AI tạm lỗi: ném lỗi để consumer thử lại, phiên bản vẫn chờ; AI từ chối kiểm: ghi ERROR, giữ nội dung', async () => {
    await call(seller, 'PUT', '/catalog/products/p-1', product());
    const [{ envelope }] = (await ctx.db.query(`SELECT envelope FROM messaging.outbox WHERE envelope->>'type' = $1`,
      [PRODUCT_REVIEW_REQUESTED])).rows;
    verdict = serviceUnavailable('kiểm duyệt AI');
    await assert.rejects(deliverReview(envelope.payload), { status: 503 });
    assert.equal((await versions('p-1')).versions[0].review, 'CHECKING');

    verdict = new ModerationUnavailableError('OpenAI moderation trả 401', 401);
    await deliverReview(envelope.payload);
    assert.equal((await versions('p-1')).versions[0].review, 'ERROR');
    assert.ok(await live('p-1'));
  });

  test('chỉ người bán sở hữu hoặc quản trị viên xem được lịch sử phiên bản', async () => {
    await call(seller, 'PUT', '/catalog/products/p-1', product());
    const other = await ctx.signIn('seller-2', 'SELLER');
    assert.equal((await call(other, 'GET', '/catalog/products/p-1/versions')).statusCode, 404);
    assert.equal((await call(null, 'GET', '/catalog/products/p-1/versions')).statusCode, 401);
    assert.equal((await call(admin, 'GET', '/catalog/products/p-1/versions')).statusCode, 200);
  });

  test('quản trị viên sửa trực tiếp: không qua AI', async () => {
    await call(seller, 'PUT', '/catalog/products/p-1', product());
    await ctx.db.query(`DELETE FROM messaging.outbox`);
    await call(admin, 'PUT', '/catalog/products/p-1', product({ title: 'Sửa bởi admin' }));
    assert.equal(await runReviews(), 0);
  });
});
