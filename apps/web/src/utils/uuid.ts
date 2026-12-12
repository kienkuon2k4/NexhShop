/**
 * UUID v4. `crypto.randomUUID` chỉ có trong secure context (HTTPS hoặc localhost): mở web qua HTTP bằng tên miền khác
 * (cluster lab) thì không có, nên tự tạo từ `crypto.getRandomValues` (có ở mọi nơi).
 */
export function newUuid(source: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> = crypto): string {
  if (typeof source.randomUUID === 'function') return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // phiên bản 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // biến thể RFC 9562
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
