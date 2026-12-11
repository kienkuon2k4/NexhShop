/** Service phía sau gateway. Thêm service mới: thêm tên ở đây, địa chỉ trong config và luật trong ROUTES. */
export type ServiceName = 'identity' | 'ordering' | 'search' | 'media' | 'payment' | 'notification' | 'chat' | 'core';

/** Tên hiển thị trong thông báo lỗi khi service không trả lời. */
export const SERVICE_LABELS: Record<ServiceName, string> = {
  identity: 'tài khoản',
  ordering: 'đơn hàng',
  search: 'tìm kiếm',
  media: 'ảnh',
  payment: 'thanh toán',
  notification: 'thông báo',
  chat: 'chat',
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
  { service: 'identity', exact: '/me/password' },
  { service: 'identity', exact: '/me/email' },
  { service: 'identity', prefix: '/.well-known' },
  { service: 'ordering', prefix: '/orders' },
  { service: 'ordering', prefix: '/me/orders' },
  { service: 'ordering', prefix: '/me/checkouts' },
  { service: 'ordering', prefix: '/seller/orders' },
  { service: 'ordering', prefix: '/seller/returns' },
  { service: 'ordering', prefix: '/admin/orders' },
  { service: 'search', prefix: '/search' },
  { service: 'media', prefix: '/media' },
  { service: 'payment', prefix: '/payments' },
  { service: 'payment', prefix: '/admin/payments' },
  { service: 'payment', prefix: '/seller/payouts' },
  { service: 'payment', prefix: '/admin/payouts' },
  { service: 'notification', prefix: '/notifications' },
  { service: 'notification', prefix: '/newsletter' },
  { service: 'chat', prefix: '/chats' },
  { service: 'chat', prefix: '/support' },
  { service: 'chat', prefix: '/admin/support' },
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

const CREDENTIAL_PATHS = new Set([
  '/auth/login', '/auth/register', '/auth/google/verify', '/auth/password/forgot', '/auth/password/reset', '/auth/email/confirm',
  '/me/password', '/me/email', '/newsletter/subscribe',
]);

/** Request đăng nhập/đăng ký/xác minh OTP và các request gửi email: giới hạn tần suất chặt hơn để chống dò mật khẩu. */
export const isCredentialRequest = (method: string, path: string) => method === 'POST' && CREDENTIAL_PATHS.has(path);
