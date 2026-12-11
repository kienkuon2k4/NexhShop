export const UNSPLASH = 'https://images.unsplash.com/';
/** Ảnh hiển thị do service media tạo (kèm một thumbnail cùng thư mục). */
export const MEDIA_DISPLAY = /\/media\/files\/[^/]+\/display\.webp$/;

/** Ảnh lấy được nhiều kích cỡ theo URL (xem image-loader.ts). Nguồn khác, vd. link ngoài của người bán, chỉ có một cỡ. */
export const isResizable = (src: string) => src.startsWith(UNSPLASH) || MEDIA_DISPLAY.test(src);
