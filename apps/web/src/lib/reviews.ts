import type { ReviewDto } from '@nextshop/contracts';
import { coreApi } from './core-api';

/**
 * Gửi đánh giá; server kiểm tra người viết đã nhận hàng và kiểm duyệt nội dung. 'pending': chờ quản trị viên duyệt.
 * Ném CoreApiError (message hiển thị được) khi bị từ chối.
 */
export async function submitReview(
  productId: string, review: { rating: number; comment: string; reviewerName?: string },
): Promise<'published' | 'pending'> {
  const result = await coreApi<{ review: ReviewDto } | { pending: true }>(
    `/catalog/products/${encodeURIComponent(productId)}/reviews`, { method: 'POST', body: review });
  return 'pending' in result ? 'pending' : 'published';
}
