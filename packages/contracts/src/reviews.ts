import { z } from 'zod';

export const MAX_REVIEW_IMAGES = 5;

export const createReviewRequestSchema = z.object({
  rating: z.number().int().min(1, 'Chọn từ 1 đến 5 sao.').max(5, 'Chọn từ 1 đến 5 sao.'),
  comment: z.string().trim().min(5, 'Nhận xét tối thiểu 5 ký tự.').max(1000, 'Nhận xét tối đa 1000 ký tự.'),
  /** Tên hiển thị; bỏ trống thì dùng tên tài khoản. */
  reviewerName: z.string().trim().max(60).optional(),
  /** URL bản hiển thị của ảnh vừa tải lên service media. */
  images: z.array(z.string().max(500)).max(MAX_REVIEW_IMAGES, `Tối đa ${MAX_REVIEW_IMAGES} ảnh.`).default([]),
});
export type CreateReviewRequest = z.input<typeof createReviewRequestSchema>;

export const replyReviewRequestSchema = z.object({
  content: z.string().trim().min(2, 'Câu trả lời quá ngắn.').max(1000, 'Câu trả lời tối đa 1000 ký tự.'),
});

export type ReviewDto = {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  images: string[];
  /** Câu trả lời của shop. */
  reply: { content: string; at: string } | null;
  /** Đánh giá chỉ nhận từ người đã nhận hàng, nên luôn là người mua đã xác thực. */
  isVerifiedBuyer: true;
  createdAt: string;
};

/** Nội dung đánh giá lúc người mua gửi (chưa đăng). */
export type ReviewContent = Omit<ReviewDto, 'id' | 'createdAt' | 'reply'>;

/** Đánh giá kèm sản phẩm, cho người bán quản lý. */
export type SellerReviewDto = ReviewDto & { product: { title: string; slug: string | null; image: string | null } };

export type ReviewSummaryDto = { productId: string; count: number; average: number };
