// Tải thường ngày: người xem danh mục, tìm kiếm, xem đơn, một phần đặt hàng COD. Tốc độ đến tăng dần (arrival rate),
// đo thời gian trả lời và tỉ lệ lỗi; thêm kiểm tra saga: đơn được nhận thì hoàn tất trong vài giây.
//
//   k6 run -e BASE_URL=http://127.0.0.1:3000 -e PEAK_RPS=50 load/k6/checkout.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { API, checkoutBody, json, login } from './lib.js';

const PEAK = Number(__ENV.PEAK_RPS || 30);
const PRODUCT = __ENV.PRODUCT_ID || 'shopee-philips-hd9280';
// Thời gian từ lúc bấm đặt tới khi saga xong (Trend kiểu thời gian của k6 tính bằng mili giây).
const sagaDuration = new Trend('checkout_saga_duration', true);

export const options = {
  scenarios: {
    browse: {
      executor: 'ramping-arrival-rate', startRate: 1, timeUnit: '1s', preAllocatedVUs: 20, maxVUs: 200,
      stages: [{ target: PEAK, duration: '30s' }, { target: PEAK, duration: '1m' }, { target: 0, duration: '10s' }],
      exec: 'browse',
    },
    buy: {
      executor: 'ramping-arrival-rate', startRate: 1, timeUnit: '1s', preAllocatedVUs: 10, maxVUs: 100,
      stages: [{ target: Math.max(1, Math.round(PEAK / 5)), duration: '30s' }, { target: Math.max(1, Math.round(PEAK / 5)), duration: '1m' }, { target: 0, duration: '10s' }],
      exec: 'buy',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:products}': ['p(95)<500'],
    'http_req_duration{name:search}': ['p(95)<500'],
    'http_req_duration{name:checkout}': ['p(95)<800'],
    checkout_saga_duration: ['p(95)<5000'],
  },
};

export function setup() {
  const buyer = login(__ENV.BUYER_EMAIL || 'customer@nextshop.vn');
  const seller = login(__ENV.SELLER_EMAIL || 'seller@nextshop.vn');
  // Đủ hàng cho cả bài thử.
  http.post(`${API}/catalog/products/${PRODUCT}/stock`, JSON.stringify({ delta: 5000 }), json(seller));
  return { buyer };
}

const QUERIES = ['noi chien', 'tai nghe', 'giay', 'balo', 'philips'];

export function browse({ buyer }) {
  check(http.get(`${API}/catalog/products`, { tags: { name: 'products' } }), { 'danh mục 200': r => r.status === 200 });
  const q = encodeURIComponent(QUERIES[Math.floor(Math.random() * QUERIES.length)]);
  check(http.get(`${API}/search?q=${q}`, { tags: { name: 'search' } }), { 'tìm kiếm 200': r => r.status === 200 });
  if (Math.random() < 0.3) {
    check(http.get(`${API}/me/orders`, json(buyer, { tags: { name: 'my-orders' } })), { 'đơn của tôi 200': r => r.status === 200 });
  }
}

export function buy({ buyer }) {
  const started = Date.now();
  const response = http.post(`${API}/orders/checkout`, checkoutBody(PRODUCT), json(buyer, { tags: { name: 'checkout' } }));
  if (!check(response, { 'đặt hàng được nhận': r => r.status === 202 || r.status === 200 })) return;
  const id = response.json('checkout.id');
  for (let i = 0; i < 20; i++) {
    const status = http.get(`${API}/me/checkouts/${id}`, json(buyer, { tags: { name: 'checkout-status' } })).json('checkout.status');
    if (status && status !== 'PROCESSING') {
      sagaDuration.add(Date.now() - started);
      check(status, { 'saga hoàn tất': s => s === 'COMPLETED' });
      return;
    }
    sleep(0.25);
  }
  check(null, { 'saga hoàn tất': () => false });
}
