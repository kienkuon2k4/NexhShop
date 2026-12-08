import sharp from 'sharp';
import { AppError } from '@nextshop/platform/http';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
// Chặn ảnh "bom giải nén" (kích thước file nhỏ nhưng số điểm ảnh khổng lồ).
const MAX_PIXELS = 40_000_000;
export const DISPLAY_SIZE = 1200;
export const THUMB_SIZE = 400;

export type ProcessedImage = { display: Buffer; thumb: Buffer; width: number; height: number };

const invalid = () => new AppError(422, 'INVALID_IMAGE', 'File không phải ảnh JPEG, PNG hoặc WebP hợp lệ.');

/**
 * Kiểm tra file thật sự là ảnh (đọc nội dung, không tin content-type trình duyệt khai), rồi tạo
 * bản hiển thị và thumbnail WebP. Xoay theo EXIF rồi bỏ toàn bộ metadata (vị trí GPS, thiết bị...).
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata()).format;
  } catch {
    throw invalid();
  }
  if (!format || !ALLOWED_FORMATS.has(format)) throw invalid();
  try {
    const base = () => sharp(input, { limitInputPixels: MAX_PIXELS }).rotate();
    const { data: display, info } = await base()
      .resize({ width: DISPLAY_SIZE, height: DISPLAY_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base()
      .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    return { display, thumb, width: info.width, height: info.height };
  } catch {
    throw invalid();
  }
}
