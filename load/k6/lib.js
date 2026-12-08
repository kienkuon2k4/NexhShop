// Dùng chung cho các kịch bản k6: đăng nhập lấy cookie phiên, gọi API qua web (/api/v1 → gateway).
import http from 'k6/http';
import { check, fail } from 'k6';

export const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
export const API = `${BASE_URL}/api/v1`;
export const PASSWORD = __ENV.DEMO_PASSWORD || '123456';

/** Đăng nhập, trả chuỗi Cookie để các VU dùng chung (setup chạy một lần). */
export function login(email) {
  const response = http.post(`${API}/auth/login`, JSON.stringify({ email, password: PASSWORD }), {
    headers: { 'content-type': 'application/json' }, tags: { name: 'login' },
  });
  if (!check(response, { 'đăng nhập được': r => r.status === 200 })) fail(`Không đăng nhập được ${email}: ${response.status} ${response.body}`);
  const session = response.cookies.nextshop_session?.[0]?.value;
  if (!session) fail('Không nhận được cookie phiên');
  return `nextshop_session=${session}`;
}

export const json = (cookie, extra = {}) => ({
  headers: { 'content-type': 'application/json', cookie, ...extra.headers },
  tags: extra.tags,
});

export function uuid() {
  // k6 không có crypto.randomUUID ở mọi phiên bản; UUID v4 từ Math.random là đủ cho dữ liệu thử.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function checkoutBody(productId, paymentMethod = 'COD') {
  return JSON.stringify({
    checkoutId: uuid(), addressId: __ENV.ADDRESS_ID || 'addr-01', paymentMethod,
    items: [{ productId, quantity: 1 }],
  });
}
