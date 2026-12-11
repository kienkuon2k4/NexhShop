// Danh mục tỉnh/thành phố - phường/xã hiện hành (2 cấp, từ 01/07/2025 không còn cấp huyện) cho form địa chỉ.
// Dữ liệu tạo bằng scripts/dia-gioi.mjs từ danh mục của Cục Thống kê; mỗi tỉnh một file trong public/dia-gioi.

const PREFIX = /^(thành phố|tp\.?|tỉnh|phường|xã|đặc khu)\s+/;

const clean = (name: string) => name.normalize('NFC').toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();

/** "Phường Cầu Giấy", "cầu giấy", "Cau Giay" đều thành "cau giay". */
export const areaKey = (name: string) => clean(name).replace(PREFIX, '')
  .normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

/** Tên file dữ liệu của một tỉnh. */
export const areaSlug = (name: string) => areaKey(name).replaceAll(' ', '-');

/**
 * Tên trong danh mục ứng với chữ người dùng nhập: đúng tên đầy đủ, hoặc tên rút gọn/không dấu nếu chỉ khớp đúng một nơi
 * ("Hiệp Hòa" mà tỉnh có cả phường lẫn xã Hiệp Hòa thì không đoán).
 */
export function findArea(names: readonly string[], input: string): string | undefined {
  const exact = names.find(name => clean(name) === clean(input));
  if (exact) return exact;
  const key = areaKey(input);
  const matches = key ? names.filter(name => areaKey(name) === key) : [];
  return matches.length === 1 ? matches[0] : undefined;
}
