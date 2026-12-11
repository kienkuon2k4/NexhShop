import { MEDIA_CONTENT_TYPES, MEDIA_MAX_BYTES, type MediaImageDto, type UploadTicketDto } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';

/**
 * Tải một ảnh (sản phẩm, đánh giá) lên service media:
 * xin vé (presigned URL) → PUT file thẳng lên kho lưu trữ → báo hoàn tất để server kiểm tra ảnh và tạo thumbnail.
 * Trả về URL ảnh hiển thị (WebP ≤1200px) và thumbnail.
 */
export async function uploadImage(file: File): Promise<MediaImageDto> {
  if (!(MEDIA_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    throw new CoreApiError(400, 'UNSUPPORTED_TYPE', `"${file.name}": chỉ nhận ảnh JPEG, PNG hoặc WebP.`);
  }
  if (file.size > MEDIA_MAX_BYTES) {
    throw new CoreApiError(400, 'FILE_TOO_LARGE', `"${file.name}": ảnh tối đa 5 MB.`);
  }
  const ticket = await coreApi<UploadTicketDto>('/media/uploads', {
    method: 'POST', body: { contentType: file.type, size: file.size },
  });
  let put: Response;
  try {
    put = await fetch(ticket.uploadUrl, { method: ticket.method, headers: ticket.headers, body: file });
  } catch {
    throw new CoreApiError(0, 'NETWORK', 'Không tải được ảnh lên kho lưu trữ. Vui lòng thử lại.');
  }
  if (!put.ok) throw new CoreApiError(put.status, 'UPLOAD_FAILED', 'Kho lưu trữ từ chối ảnh. Vui lòng thử lại.');
  const { image } = await coreApi<{ image: MediaImageDto }>(
    `/media/uploads/${encodeURIComponent(ticket.uploadId)}/complete`, { method: 'POST' });
  return image;
}
