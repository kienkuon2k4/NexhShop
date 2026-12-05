import { z } from 'zod';

export const createReviewRequestSchema = z.object({
  rating: z.number().int().min(1, 'Chọn từ 1 đến 5 sao.').max(5, 'Chọn từ 1 đến 5 sao.'),
  comment: z.string().trim().min(5, 'Nhận xét tối thiểu 5 ký tự.').max(1000, 'Nhận xét tối đa 1000 ký tự.'),
  /** Tên hiển thị; bỏ trống thì dùng tên tài khoản. */
  reviewerName: z.string().trim().max(60).optional(),
});

export type ReviewDto = {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  /** Đánh giá chỉ nhận từ người đã nhận hàng, nên luôn là người mua đã xác thực. */
  isVerifiedBuyer: true;
  createdAt: string;
};

export type ReviewSummaryDto = { productId: string; count: number; average: number };
