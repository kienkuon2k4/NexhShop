'use client';

import { thumbnailUrlOf } from '@nextshop/contracts';
import { MEDIA_DISPLAY, UNSPLASH } from './image-source';

/** Cạnh dài của thumbnail do service media tạo (services/media/src/domain/images.ts). */
const THUMB_SIZE = 400;

/**
 * Loader của next/image: xin đúng cỡ ảnh từ nơi lưu ảnh. Không dùng bộ tối ưu /_next/image vì người bán dán được link ảnh
 * từ máy chủ bất kỳ, và server của web không nên tải hộ các địa chỉ đó.
 */
export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  if (src.startsWith(UNSPLASH)) {
    const url = new URL(src);
    url.searchParams.set('w', String(width));
    url.searchParams.set('q', String(quality ?? 75));
    url.searchParams.set('auto', 'format');
    url.searchParams.set('fit', 'crop');
    return url.href;
  }
  if (MEDIA_DISPLAY.test(src)) return width <= THUMB_SIZE ? thumbnailUrlOf(src) : src;
  return src;
}
