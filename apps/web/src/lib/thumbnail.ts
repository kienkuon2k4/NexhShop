import { thumbnailUrlOf } from '@nextshop/contracts';

/** Ảnh nhỏ (thẻ sản phẩm, giỏ hàng, danh sách): dùng thumbnail do service media tạo; ảnh link ngoài giữ nguyên. */
export const thumbnailUrl = (url: string | undefined) => (url ? thumbnailUrlOf(url) : url);
