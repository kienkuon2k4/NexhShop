// Nạp đơn demo của service ordering: một đơn đã giao của customer@ (NX-2026-7842) để thử luồng trả hàng.
// Chạy lại nhiều lần không tạo bản trùng. Id tài khoản (usr-cust-01...) khớp với seed của identity và core.
import type { AddressDto } from '@nextshop/contracts';
import { createDb, ensureDatabase, withTransaction } from '@nextshop/platform/db';
import { loadConfig } from '../config.ts';
import { migrate } from '../data/db.ts';

// Danh mục demo nằm trong web (giống seed của core); image Docker của ordering chép kèm thư mục này.
type DemoProduct = Record<string, unknown> & {
  id: string; title: string; price: number; sellerId: string; shopName: string; image?: string;
};
const MOCK_DATA = new URL('../../../../apps/web/src/data/mockData.ts', import.meta.url).href;
const { MOCK_PRODUCTS } = await import(MOCK_DATA) as { MOCK_PRODUCTS: DemoProduct[] };

// Địa chỉ chụp vào đơn (giống địa chỉ addr-01 trong seed của identity).
const DEMO_DELIVERY_ADDRESS: AddressDto = {
  id: 'addr-01', receiverName: 'Nguyễn Văn Mua', phone: '0988 123 456', addressLine: 'Số 18, Ngõ 86 Cầu Giấy',
  ward: 'Phường Quan Hoa', district: 'Quận Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
};

const config = loadConfig();
if (config.env !== 'production') await ensureDatabase(config.databaseUrl);
const db = createDb(config.databaseUrl);
try {
  await migrate(db, console.log);
  await seedDeliveredOrder();
  console.log('Ordering: xong.');
} finally {
  await db.end();
}

async function seedDeliveredOrder() {
  const orderId = 'ord-init-01';
  if ((await db.query(`SELECT 1 FROM ordering.orders WHERE id = $1`, [orderId])).rowCount) return;
  const product = MOCK_PRODUCTS.find(entry => entry.id === 'shopee-philips-hd9280');
  if (!product) return;
  await withTransaction(db, async client => {
    const checkoutId = '0b6c2d8e-7f40-4c4a-9d55-2f6a3c1e7842';
    const placedAt = '2026-11-12T09:30:00+07:00';
    await client.query(`
      INSERT INTO ordering.checkouts (id, buyer_id, status, payment_method, shipping_method, shipping_address, request, created_at)
      VALUES ($1, 'usr-cust-01', 'COMPLETED', 'COD', 'EXPRESS_2H', $2, $3, $4)`,
    [checkoutId, DEMO_DELIVERY_ADDRESS, { items: [{ productId: product.id, quantity: 1 }] }, placedAt]);
    await client.query(`
      INSERT INTO ordering.orders (id, order_number, checkout_id, buyer_id, seller_id, shop_name, status, payment_method,
        shipping_method, shipping_address, subtotal, shipping_fee, shipping_discount, total, delivery_estimate,
        carrier, tracking_code, shipping_stage, created_at, updated_at)
      VALUES ($1, 'NX-2026-7842', $2, 'usr-cust-01', $3, $4, 'DELIVERED', 'COD', 'EXPRESS_2H', $5, $6, 30000, 30000, $6,
        'Đã giao thành công lúc 11:25 ngày 12/11/2026', 'NEXTSHIP', 'NS20267842', 'OUT_FOR_DELIVERY', $7, '2026-11-12T11:25:00+07:00')`,
    [orderId, checkoutId, product.sellerId, product.shopName, DEMO_DELIVERY_ADDRESS, product.price, placedAt]);
    await client.query(`
      INSERT INTO ordering.order_items (order_id, line_no, product_id, title, image, variant, unit_price, quantity, product)
      VALUES ($1, 1, $2, $3, $4, 'Bản Tiêu Chuẩn 6.5L', $5, 1, $6)`,
    [orderId, product.id, product.title, product.image ?? null, product.price, product]);
    const events: Array<[string, string, string, string]> = [
      ['CREATED', 'Đặt hàng thành công', 'BUYER', '2026-11-12T09:30:00+07:00'],
      ['STATUS_CHANGED', 'Shop đang đóng gói', 'SELLER', '2026-11-12T09:45:00+07:00'],
      ['STATUS_CHANGED', 'Đã bàn giao đơn vị vận chuyển', 'SELLER', '2026-11-12T10:10:00+07:00'],
      ['STATUS_CHANGED', 'Giao hàng thành công', 'SELLER', '2026-11-12T11:25:00+07:00'],
    ];
    const statuses = ['PENDING', 'PACKING', 'SHIPPED', 'DELIVERED'];
    for (const [index, [type, label, actor, at]] of events.entries()) {
      await client.query(`
        INSERT INTO ordering.order_events (order_id, type, label, actor, status, at) VALUES ($1, $2, $3, $4, $5, $6)`,
      [orderId, type, label, actor, statuses[index], at]);
    }
  });
  console.log('Đơn demo NX-2026-7842 (đã giao) cho customer@nextshop.vn');
}
