/** Service phía sau gateway. Thêm service mới: thêm tên ở đây, địa chỉ trong config và luật trong ROUTES. */
export type ServiceName = 'identity' | 'core';

/** Tên hiển thị trong thông báo lỗi khi service không trả lời. */
export const SERVICE_LABELS: Record<ServiceName, string> = {
  identity: 'tài khoản',
  core: 'cửa hàng',
};

type Rule = { service: ServiceName; exact?: string; prefix?: string };

/**
 * Luật định tuyến theo đường dẫn, xét theo thứ tự; không khớp luật nào thì về core.
 * `prefix` khớp chính nó và mọi đường dẫn con (`/me/addresses` khớp `/me/addresses/1`, không khớp `/me/addressesX`).
 */
const ROUTES: Rule[] = [
  { service: 'identity', prefix: '/auth' },
  { service: 'identity', exact: '/me' },
  { service: 'identity', prefix: '/me/addresses' },
  { service: 'identity', prefix: '/.well-known' },
];

const matches = (path: string, rule: Rule) =>
  rule.exact !== undefined
    ? path === rule.exact
    : path === rule.prefix || path.startsWith(`${rule.prefix}/`);

/** Đường dẫn (không kèm query) thuộc service nào. */
export function serviceFor(path: string): ServiceName {
  return ROUTES.find(rule => matches(path, rule))?.service ?? 'core';
}

/** API nội bộ giữa các service: không bao giờ mở ra ngoài qua gateway. */
export const isInternalPath = (path: string) => path === '/internal' || path.startsWith('/internal/');

/** Request đăng nhập/đăng ký/xác minh OTP: giới hạn tần suất chặt hơn để chống dò mật khẩu. */
export const isCredentialRequest = (method: string, path: string) =>
  method === 'POST' && ['/auth/login', '/auth/register', '/auth/google/verify'].includes(path);
