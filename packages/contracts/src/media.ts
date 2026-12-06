import { z } from 'zod';

/** Ảnh nhận được: JPEG, PNG, WebP, tối đa 5 MB. Server kiểm tra lại nội dung thật sau khi tải lên. */
export const MEDIA_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;

export const createUploadRequestSchema = z.object({
  contentType: z.enum(MEDIA_CONTENT_TYPES, 'Chỉ nhận ảnh JPEG, PNG hoặc WebP.'),
  size: z.number().int().positive().max(MEDIA_MAX_BYTES, 'Ảnh tối đa 5 MB.'),
});
export type CreateUploadRequest = z.infer<typeof createUploadRequestSchema>;

/** Vé tải lên: trình duyệt PUT file thẳng lên kho lưu trữ (presigned URL), không đi qua server. */
export type UploadTicketDto = {
  uploadId: string;
  uploadUrl: string;
  method: 'PUT';
  /** Header phải gửi kèm khi PUT (đã nằm trong chữ ký). */
  headers: Record<string, string>;
  expiresAt: string;
};

/** Ảnh đã xử lý: bản hiển thị (tối đa 1200px) và thumbnail (tối đa 400px), WebP, đã bỏ EXIF. */
export type MediaImageDto = {
  id: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
};

/** URL ảnh thumbnail tương ứng với ảnh do service media tạo; ảnh ngoài (link) giữ nguyên. */
export const thumbnailUrlOf = (url: string) => url.replace(/\/display\.webp$/, '/thumb.webp');
