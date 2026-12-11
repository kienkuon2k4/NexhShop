import type { ModerationEntryDto, ReviewContent, ReviewDto } from '@nextshop/contracts';
import type { Product, ProductReview } from '@/types';

export type ModerationEntry = {
  id: string;
  categories: string[];
  submittedAt: string;
  submittedByName?: string;
  decidedAt?: string;
  decidedBy?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
} & (
  { kind: 'product'; action: 'create' | 'edit'; product: Product; submittedBySellerId?: string } |
  { kind: 'review'; productId: string; review: ProductReview }
);

const formatTime = (iso: string) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

export function toUiReview(review: ReviewDto): ProductReview {
  return {
    id: review.id,
    userId: review.userId,
    userName: review.userName,
    rating: review.rating,
    comment: review.comment,
    images: review.images,
    reply: review.reply ? { content: review.reply.content, at: formatTime(review.reply.at) } : undefined,
    createdAt: formatTime(review.createdAt),
    isVerifiedBuyer: review.isVerifiedBuyer,
  };
}

/** Mục kiểm duyệt từ core sang dạng màn hình kiểm duyệt dùng. */
export function toModerationEntry(dto: ModerationEntryDto): ModerationEntry {
  const common = {
    id: dto.id,
    categories: dto.categories,
    submittedAt: dto.createdAt,
    submittedByName: dto.submittedByName,
    decidedAt: dto.decidedAt ?? undefined,
    decidedBy: dto.decidedByName ?? undefined,
    reason: dto.reason ?? undefined,
    status: dto.status.toLowerCase() as ModerationEntry['status'],
  };
  if (dto.kind === 'review') {
    const review = dto.payload as ReviewContent;
    return {
      ...common,
      kind: 'review',
      productId: dto.targetId,
      review: toUiReview({ ...review, id: dto.id, createdAt: dto.createdAt, reply: null }),
    };
  }
  return {
    ...common,
    kind: 'product',
    action: dto.action ?? 'edit',
    product: { ...(dto.payload as unknown as Product), id: dto.targetId },
    submittedBySellerId: dto.submittedBy,
  };
}
