import { z } from 'zod';
import type { ReviewDto } from './reviews.ts';

export type ModerationKind = 'product' | 'review';
export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Kết quả kiểm tra nội dung tự động (AI hoặc bộ từ khóa dự phòng). */
export type ContentCheck = { flagged: boolean; categories: string[] };

export type ModerationEntryDto = {
  id: string;
  kind: ModerationKind;
  /** Sản phẩm: tạo mới hay sửa. */
  action: 'create' | 'edit' | null;
  /** id sản phẩm (cả với đánh giá). */
  targetId: string;
  submittedBy: string;
  submittedByName: string;
  /** Nội dung chờ duyệt: dữ liệu sản phẩm, hoặc đánh giá. */
  payload: Record<string, unknown> | Omit<ReviewDto, 'id' | 'createdAt'>;
  categories: string[];
  status: ModerationStatus;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
};

/** Phản hồi khi nội dung bị gắn cờ và chuyển sang chờ duyệt (HTTP 202). */
export type PendingModerationResponse = { pending: true; entry: ModerationEntryDto };

export const moderationDecisionSchema = z.object({ reason: z.string().trim().max(500).optional() });
export const moderationRejectSchema = z.object({
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối.').max(500),
});

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const text = (value: unknown) => (typeof value === 'string' ? [value] : []);

/** Phần nội dung sản phẩm cần kiểm duyệt: chữ hiển thị và ảnh. */
export function productModerationContent(product: Record<string, unknown>) {
  const specs = Array.isArray(product.specifications) ? product.specifications as Array<Record<string, unknown>> : [];
  const variants = product.variants as { name?: unknown; options?: Array<{ label?: unknown }> } | undefined;
  return {
    text: [
      ...text(product.title), ...text(product.brand), ...text(product.fullDescription), ...texts(product.bulletPoints),
      ...specs.flatMap(spec => [...text(spec.label), ...text(spec.value)]),
      ...(variants ? [...text(variants.name), ...(variants.options ?? []).flatMap(option => text(option.label))] : []),
    ].filter(Boolean).join('\n'),
    images: [...new Set([...text(product.image), ...texts(product.gallery)])].filter(Boolean),
  };
}
