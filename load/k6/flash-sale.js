// Flash sale: nhiều người cùng bấm mua một lúc. Kiểm tra cổng suất (Redis + Lua) của ordering:
// số đơn được nhận (202) không vượt số suất, phần còn lại bị từ chối ngay (409 FLASH_SALE_SOLD_OUT), không lỗi 5xx,
// và trả lời nhanh dù dồn dập. Sau đó đối chiếu với kho của core: số suất đã bán = số đơn được giữ hàng.
//
//   k6 run -e BASE_URL=http://127.0.0.1:3000 -e QUOTA=100 -e BUYERS=400 load/k6/flash-sale.js
// Cần: dữ liệu demo (npm run db:seed), gateway nới RATE_LIMIT_PER_MINUTE (mọi request đến từ một IP).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { API, checkoutBody, json, login } from './lib.js';

const QUOTA = Number(__ENV.QUOTA || 100);
const BUYERS = Number(__ENV.BUYERS || 400);
const PRODUCT = __ENV.PRODUCT_ID || 'shopee-philips-hd9280';

const accepted = new Counter('flash_accepted');
const soldOut = new Counter('flash_sold_out');
const unexpected = new Counter('flash_unexpected');

export const options = {
  scenarios: {
    // Mọi lượt mua dồn vào cùng lúc: BUYERS lượt chia cho 100 VU.
    rush: { executor: 'shared-iterations', vus: Math.min(100, BUYERS), iterations: BUYERS, maxDuration: '2m' },
  },
  thresholds: {
    'http_req_duration{name:checkout}': ['p(95)<800'],
    flash_unexpected: ['count==0'],
    // Không bán vượt suất.
    flash_accepted: [`count<=${QUOTA}`],
  },
};

export function setup() {
  const seller = login(__ENV.SELLER_EMAIL || 'seller@nextshop.vn');
  const admin = login(__ENV.ADMIN_EMAIL || 'admin@nextshop.vn');
  const buyer = login(__ENV.BUYER_EMAIL || 'customer@nextshop.vn');

  // Đăng ký cũ còn chờ duyệt / đang chạy trên sản phẩm này: dọn đi để bắt đầu từ đầu.
  const existing = http.get(`${API}/admin/flash-sales`, json(admin)).json('flashSales') || [];
  for (const sale of existing.filter(s => s.productId === PRODUCT)) {
    if (sale.status === 'PENDING') http.post(`${API}/admin/flash-sales/${sale.id}/reject`, '{}', json(admin));
    if (sale.status === 'APPROVED') http.post(`${API}/admin/flash-sales/${sale.id}/end`, '{}', json(admin));
  }
  // Đủ hàng cho số suất (kho chặn bán vượt tồn; ở đây chỉ thử cổng suất).
  http.post(`${API}/catalog/products/${PRODUCT}/stock`, JSON.stringify({ delta: QUOTA * 2 }), json(seller));
  const requested = http.post(`${API}/seller/flash-sales`, JSON.stringify({
    productId: PRODUCT, slotName: '⚡ Flash Sale Giờ Vàng 12:00 - 14:00 (Hôm nay)', discountPercent: 30, quantityCommitted: QUOTA,
  }), json(seller));
  check(requested, { 'đăng ký flash sale': r => r.status === 201 }) || console.error(requested.body);
  const approved = http.post(`${API}/admin/flash-sales/${requested.json('flashSale.id')}/approve`, '{}', json(admin));
  check(approved, { 'duyệt flash sale': r => r.status === 200 }) || console.error(approved.body);
  // Ordering mở cổng suất khi nhận flash_sale.started (bất đồng bộ qua RabbitMQ).
  sleep(Number(__ENV.GATE_WAIT_SECONDS || 3));
  return { buyer, admin, flashSaleId: requested.json('flashSale.id') };
}

export default function ({ buyer }) {
  const response = http.post(`${API}/orders/checkout`, checkoutBody(PRODUCT), json(buyer, { tags: { name: 'checkout' } }));
  if (response.status === 202) accepted.add(1);
  else if (response.status === 409 && response.json('error.code') === 'FLASH_SALE_SOLD_OUT') soldOut.add(1);
  else {
    unexpected.add(1);
    console.warn(`Trả lời ngoài dự kiến ${response.status}: ${response.body}`);
  }
}

export function teardown({ admin, flashSaleId }) {
  // Đơn được nhận đi tiếp saga ở kho; đợi chút rồi xem kho bán bao nhiêu suất.
  sleep(5);
  const sale = (http.get(`${API}/admin/flash-sales`, json(admin)).json('flashSales') || []).find(s => s.id === flashSaleId);
  console.log(`Kho ghi nhận đã bán ${sale?.soldCount} / ${QUOTA} suất (trạng thái ${sale?.status}).`);
  check(sale, { 'kho không bán vượt suất': s => !!s && s.soldCount <= QUOTA });
}
