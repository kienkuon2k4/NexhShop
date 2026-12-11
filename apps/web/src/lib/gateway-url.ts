/** Địa chỉ API Gateway mà server của web gọi trực tiếp (đọc lúc chạy; rewrites /api/v1 đọc lúc build, xem next.config.ts). */
export const gatewayUrl = () =>
  (process.env.API_GATEWAY_URL || process.env.CORE_API_URL || 'http://localhost:8080').replace(/\/+$/, '');
