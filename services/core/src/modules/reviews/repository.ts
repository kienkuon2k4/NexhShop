import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type {
  ModerationEntryDto, PendingModerationResponse, ReviewDto, ReviewSummaryDto, UserDto, createReviewRequestSchema,
} from '@nextshop/contracts';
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

type ReviewRow = {
  id: string; product_id: string; user_id: string; user_name: string; rating: number; comment: string; created_at: Date;
};

const toReview = (row: ReviewRow): ReviewDto => ({
  id: row.id,
  productId: row.product_id,
  userId: row.user_id,
  userName: row.user_name,
  rating: row.rating,
  comment: row.comment,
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

type ReviewPayload = Omit<ReviewDto, 'id' | 'createdAt'>;

async function insertReview(db: Db, payload: ReviewPayload) {
  try {
    return await withTransaction(db, async client => {
      const { rows: [row] } = await client.query<ReviewRow>(`
        INSERT INTO reviews.reviews (id, product_id, user_id, user_name, rating, comment)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [`rev-${randomUUID()}`, payload.productId, payload.userId, payload.userName, payload.rating, payload.comment]);
      // Điểm đánh giá nằm trong index tìm kiếm.
      await catalog.productsChanged(client, [payload.productId]);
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
export const publishApproved = (db: Db, entry: ModerationEntryDto) => insertReview(db, entry.payload as ReviewPayload);

type ReviewInput = z.output<typeof createReviewRequestSchema>;

/**
 * Người mua đánh giá sản phẩm đã nhận. Nội dung được kiểm duyệt tự động: bị gắn cờ thì chờ quản trị viên duyệt.
 */
export async function createReview(
  db: Db, check: ContentChecker, user: UserDto, productId: string, input: ReviewInput,
): Promise<{ review: ReviewDto } | PendingModerationResponse> {
  const product = await catalog.findProduct(db, productId);
  if (!product || product.deleted_at) throw notFound('sản phẩm');
  if (!await hasDeliveredPurchase(db, user.id, productId)) {
    throw new AppError(403, 'NOT_PURCHASED', 'Chỉ khách hàng đã mua và nhận sản phẩm thành công mới có thể gửi đánh giá.');
  }
  const existing = await db.query(`SELECT 1 FROM reviews.reviews WHERE product_id = $1 AND user_id = $2`, [productId, user.id]);
  if (existing.rowCount) throw new AppError(409, 'ALREADY_REVIEWED', 'Bạn đã đánh giá sản phẩm này.');
  if (await moderation.hasPending(db, 'review', productId, user.id)) throw moderation.alreadyPending();

  const payload: ReviewPayload = {
    productId, userId: user.id, userName: input.reviewerName || user.name, rating: input.rating, comment: input.comment,
    isVerifiedBuyer: true,
  };
  const result = await check({ text: `${payload.userName}\n${payload.comment}` });
  if (result.flagged) {
    const entry = await moderation.enqueue(db, user, {
      kind: 'review', targetId: productId, payload, categories: result.categories,
    });
    return { pending: true, entry };
  }
  return { review: await insertReview(db, payload) };
}
