import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  REVIEW_CREATED, REVIEW_REPLIED,
  type ModerationEntryDto, type PendingModerationResponse, type ReviewContent, type ReviewCreatedPayload, type ReviewDto,
  type ReviewRepliedPayload, type ReviewSummaryDto, type SellerReviewDto, type UserDto, type createReviewRequestSchema,
} from '@nextshop/contracts';
import { enqueueEvent } from '@nextshop/platform/messaging';
import { withTransaction, type Db, type Queryable } from '../../data/db.ts';
import { AppError, notFound } from '../../http/errors.ts';
import * as catalog from '../catalog/repository.ts';
import type { ContentChecker } from '../moderation/checker.ts';
import * as moderation from '../moderation/repository.ts';

// Ai đã nhận thành công sản phẩm nào: bản chiếu từ sự kiện order.delivered của service ordering.
export async function recordPurchases(client: Queryable, buyerId: string, productIds: string[]) {
  await client.query(`
    INSERT INTO reviews.purchases (buyer_id, product_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
  [buyerId, [...new Set(productIds)]]);
}

async function hasDeliveredPurchase(db: Queryable, buyerId: string, productId: string) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM reviews.purchases WHERE buyer_id = $1 AND product_id = $2`, [buyerId, productId]);
  return !!rowCount;
}

const slugOf = ({ data }: Pick<catalog.ProductRow, 'data'>) => (typeof data.slug === 'string' ? data.slug : null);

type ReviewRow = {
  id: string; product_id: string; user_id: string; user_name: string; rating: number; comment: string; created_at: Date;
  images: string[]; reply: string | null; replied_at: Date | null;
};

const toReview = (row: ReviewRow): ReviewDto => ({
  id: row.id,
  productId: row.product_id,
  userId: row.user_id,
  userName: row.user_name,
  rating: row.rating,
  comment: row.comment,
  images: row.images,
  reply: row.reply === null ? null : { content: row.reply, at: row.replied_at!.toISOString() },
  isVerifiedBuyer: true,
  createdAt: row.created_at.toISOString(),
});

export async function listReviews(db: Queryable, productId: string): Promise<ReviewDto[]> {
  const { rows } = await db.query<ReviewRow>(
    `SELECT * FROM reviews.reviews WHERE product_id = $1 ORDER BY created_at DESC LIMIT 200`, [productId]);
  return rows.map(toReview);
}

/** Số đánh giá và điểm trung bình (1 chữ số thập phân) của mọi sản phẩm có đánh giá. */
export async function listSummaries(db: Queryable): Promise<ReviewSummaryDto[]> {
  const { rows } = await db.query<{ product_id: string; count: number; average: string }>(`
    SELECT product_id, count(*)::int AS count, round(avg(rating), 1) AS average
    FROM reviews.reviews GROUP BY product_id`);
  return rows.map(row => ({ productId: row.product_id, count: row.count, average: Number(row.average) }));
}

/** Các sản phẩm người này đã đánh giá, kể cả đánh giá đang chờ duyệt. */
export async function listReviewedProducts(db: Queryable, userId: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(`
    SELECT product_id AS id FROM reviews.reviews WHERE user_id = $1
    UNION SELECT target_id FROM moderation.entries WHERE kind = 'review' AND submitted_by = $1 AND status = 'PENDING'`, [userId]);
  return rows.map(row => row.id);
}

async function insertReview(db: Db, payload: ReviewContent) {
  try {
    return await withTransaction(db, async client => {
      const { rows: [row] } = await client.query<ReviewRow>(`
        INSERT INTO reviews.reviews (id, product_id, user_id, user_name, rating, comment, images)
        VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [`rev-${randomUUID()}`, payload.productId, payload.userId, payload.userName, payload.rating, payload.comment,
        // Đánh giá chờ duyệt gửi từ trước khi có ảnh thì không có trường này.
        payload.images ?? []]);
      // Điểm đánh giá nằm trong index tìm kiếm.
      await catalog.productsChanged(client, [payload.productId]);
      const product = await catalog.findProduct(client, payload.productId);
      if (product && !product.deleted_at) {
        const event: ReviewCreatedPayload = {
          reviewId: row.id, productTitle: product.title, productSlug: slugOf(product), sellerId: product.seller_id,
          userName: row.user_name, rating: row.rating, comment: row.comment,
        };
        await enqueueEvent(client, { producer: 'core', type: REVIEW_CREATED, payload: event });
      }
      return toReview(row);
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new AppError(409, 'ALREADY_REVIEWED', 'Bạn đã đánh giá sản phẩm này.');
    }
    throw error;
  }
}

/** Đăng đánh giá đã được quản trị viên duyệt. */
export const publishApproved = (db: Db, entry: ModerationEntryDto) => insertReview(db, entry.payload as ReviewContent);

/** `mediaPublicUrl`: tiền tố URL của ảnh do service media tạo; ảnh đánh giá chỉ nhận từ đó. */
export type ReviewDeps = { db: Db; check: ContentChecker; mediaPublicUrl: string };

const MEDIA_FILE = /^\/[0-9a-f-]{36}\/display\.webp$/;

type ReviewInput = z.output<typeof createReviewRequestSchema>;

/**
 * Người mua đánh giá sản phẩm đã nhận. Nội dung được kiểm duyệt tự động: bị gắn cờ thì chờ quản trị viên duyệt.
 */
export async function createReview(
  { db, check, mediaPublicUrl }: ReviewDeps, user: UserDto, productId: string, input: ReviewInput,
): Promise<{ review: ReviewDto } | PendingModerationResponse> {
  const uploaded = (url: string) => url.startsWith(`${mediaPublicUrl}/`) && MEDIA_FILE.test(url.slice(mediaPublicUrl.length));
  if (!input.images.every(uploaded)) throw new AppError(400, 'INVALID_IMAGE', 'Ảnh đánh giá phải được tải lên từ NextShop.');
  const product = await catalog.findProduct(db, productId);
  if (!product || product.deleted_at) throw notFound('sản phẩm');
  if (!await hasDeliveredPurchase(db, user.id, productId)) {
    throw new AppError(403, 'NOT_PURCHASED', 'Chỉ khách hàng đã mua và nhận sản phẩm thành công mới có thể gửi đánh giá.');
  }
  const existing = await db.query(`SELECT 1 FROM reviews.reviews WHERE product_id = $1 AND user_id = $2`, [productId, user.id]);
  if (existing.rowCount) throw new AppError(409, 'ALREADY_REVIEWED', 'Bạn đã đánh giá sản phẩm này.');
  if (await moderation.hasPending(db, 'review', productId, user.id)) throw moderation.alreadyPending();

  const payload: ReviewContent = {
    productId, userId: user.id, userName: input.reviewerName || user.name, rating: input.rating, comment: input.comment,
    images: [...new Set(input.images)], isVerifiedBuyer: true,
  };
  const result = await check({ text: `${payload.userName}\n${payload.comment}`, images: payload.images });
  if (result.flagged) {
    const entry = await moderation.enqueue(db, user, {
      kind: 'review', targetId: productId, payload, categories: result.categories,
    });
    return { pending: true, entry };
  }
  return { review: await insertReview(db, payload) };
}

// ---------- Người bán trả lời đánh giá ----------

/** Đánh giá của mọi sản phẩm shop đang bán, mới nhất trước. */
export async function listSellerReviews(db: Queryable, sellerId: string): Promise<SellerReviewDto[]> {
  const { rows } = await db.query<ReviewRow & { title: string; data: Record<string, unknown> }>(`
    SELECT r.*, p.title, p.data FROM reviews.reviews r JOIN catalog.products p ON p.id = r.product_id
    WHERE p.seller_id = $1 AND p.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT 300`, [sellerId]);
  return rows.map(row => ({
    ...toReview(row),
    product: { title: row.title, slug: slugOf(row), image: typeof row.data.image === 'string' ? row.data.image : null },
  }));
}

/** Đánh giá cho sản phẩm của người bán này, đã khóa dòng; của shop khác thì coi như không có. */
async function lockOwnReview(client: Queryable, seller: UserDto, reviewId: string) {
  const { rows: [row] } = await client.query<ReviewRow>(`
    SELECT r.* FROM reviews.reviews r JOIN catalog.products p ON p.id = r.product_id
    WHERE r.id = $1 AND p.seller_id = $2 FOR UPDATE OF r`, [reviewId, seller.id]);
  if (!row) throw notFound('đánh giá');
  return row;
}

/** Shop trả lời đánh giá, hoặc sửa câu trả lời. Nội dung bị gắn cờ thì từ chối luôn để shop viết lại. */
export async function replyToReview({ db, check }: Pick<ReviewDeps, 'db' | 'check'>, seller: UserDto, reviewId: string, content: string) {
  // Kiểm tra quyền trước khi gọi kiểm duyệt (có thể mất vài giây, nên không làm trong transaction).
  await lockOwnReview(db, seller, reviewId);
  if ((await check({ text: content })).flagged) {
    throw new AppError(422, 'CONTENT_FLAGGED', 'Câu trả lời có nội dung không phù hợp. Vui lòng viết lại.');
  }
  return withTransaction(db, async client => {
    const before = await lockOwnReview(client, seller, reviewId);
    const { rows: [row] } = await client.query<ReviewRow>(
      `UPDATE reviews.reviews SET reply = $2, replied_at = now() WHERE id = $1 RETURNING *`, [reviewId, content]);
    const product = before.reply === null ? await catalog.findProduct(client, row.product_id) : null;
    if (product) {
      const payload: ReviewRepliedPayload = {
        reviewId, productTitle: product.title, productSlug: slugOf(product), buyerId: row.user_id, shopName: product.shop_name, reply: content,
      };
      await enqueueEvent(client, { producer: 'core', type: REVIEW_REPLIED, payload });
    }
    return toReview(row);
  });
}

export async function removeReply(db: Db, seller: UserDto, reviewId: string) {
  return withTransaction(db, async client => {
    await lockOwnReview(client, seller, reviewId);
    const { rows: [row] } = await client.query<ReviewRow>(
      `UPDATE reviews.reviews SET reply = NULL, replied_at = NULL WHERE id = $1 RETURNING *`, [reviewId]);
    return toReview(row);
  });
}
