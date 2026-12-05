// Nạp dữ liệu demo cho môi trường dev: tài khoản (mật khẩu 123456), sản phẩm, voucher và một đơn đã giao.
// Chạy lại nhiều lần không tạo bản trùng và không ghi đè dữ liệu đã sửa.
// Giữ nguyên id cũ (usr-seller-01...) vì dữ liệu sản phẩm demo gắn sellerId theo các id này.
import { randomUUID } from 'node:crypto';
import { FLASH_SALE_SLOTS, type VoucherDto } from '@nextshop/contracts';
import type { AddressFields } from '../modules/identity/repository.ts';
import { loadConfig } from '../config.ts';
import { createDb, migrate, withTransaction, type Db } from '../db.ts';
import { displayData, lockProducts, setSponsored, toProductDto } from '../modules/catalog/repository.ts';
import { hashPassword } from '../modules/identity/passwords.ts';
import { createAddress, createUser, findUserById, listAddresses } from '../modules/identity/repository.ts';
import { requestFlashSale, upsertVoucher } from '../modules/promotions/repository.ts';
import { createShop } from '../modules/shops/repository.ts';
import { seedConversation } from '../modules/support/repository.ts';

// Danh mục demo vẫn nằm trong web (giao diện dùng làm dữ liệu dự phòng); image Docker của core chép kèm thư mục này.
// Import động để typecheck của core không kéo theo mã của web.
type DemoProduct = Record<string, unknown> & {
  id: string; title: string; price: number; sellerId?: string; shopName?: string;
  inStock: boolean; stockQuantity?: number; isFlashSale?: boolean; flashSalePrice?: number; isSponsored?: boolean;
  boostBudgetDaily?: number;
};
const MOCK_DATA = new URL('../../../../apps/web/src/data/mockData.ts', import.meta.url).href;
const { MOCK_PRODUCTS } = await import(MOCK_DATA) as { MOCK_PRODUCTS: DemoProduct[] };
type DemoShopApplication = {
  id: string; userEmail: string; shopName: string; description?: string; category: string; phone: string;
  taxOrId: string; address: string; openTime?: string; closeTime?: string;
};
const ACCOUNTS_DATA = new URL('../../../../apps/web/src/data/demo-accounts.ts', import.meta.url).href;
const { DEMO_SHOP_APPLICATIONS } = await import(ACCOUNTS_DATA) as { DEMO_SHOP_APPLICATIONS: DemoShopApplication[] };

const DEMO_PASSWORD = '123456';

const users = [
  { id: 'usr-admin-01', name: 'Quản Trị Viên Tối Cao', role: 'ADMIN', phone: '0901 888 999', emails: ['admin@nextshop.vn'] },
  { id: 'usr-seller-01', name: 'Shop Gia Dụng Việt', role: 'SELLER', phone: '0912 888 777', emails: ['seller@nextshop.vn'] },
  { id: 'usr-seller-02', name: 'NextStreet Fashion Store', role: 'SELLER', phone: '0933 666 888', emails: ['fashion@nextshop.vn', 'thoitrang@nextshop.vn'] },
  { id: 'usr-seller-03', name: 'TechZone Phụ Kiện Store', role: 'SELLER', phone: '0977 111 222', emails: ['tech@nextshop.vn', 'dientu@nextshop.vn'] },
  { id: 'usr-seller-04', name: 'NextTravel Balo Store', role: 'SELLER', phone: '0944 555 333', emails: ['travel@nextshop.vn', 'phukien@nextshop.vn'] },
  { id: 'usr-cust-01', name: 'Nguyễn Văn Mua', role: 'CUSTOMER', phone: '0988 123 456', emails: ['customer@nextshop.vn'] },
] as const;

const customerAddresses: Array<AddressFields & { id: string }> = [
  {
    id: 'addr-01', receiverName: 'Nguyễn Văn Mua', phone: '0988 123 456', addressLine: 'Số 18, Ngõ 86 Cầu Giấy',
    ward: 'Phường Quan Hoa', district: 'Quận Cầu Giấy', city: 'Hà Nội', label: 'HOME', isDefault: true,
  },
  {
    id: 'addr-02', receiverName: 'Nguyễn Văn Mua (Văn Phòng Tech)', phone: '0912 345 678',
    addressLine: 'Tầng 5, Tòa Nhà Keangnam Landmark 72, Đường Phạm Hùng', ward: 'Phường Mễ Trì',
    district: 'Quận Nam Từ Liêm', city: 'Hà Nội', label: 'WORK', isDefault: false,
  },
];

const db = createDb(loadConfig().databaseUrl);
try {
  await migrate(db, console.log);
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const user of users) {
    if (await findUserById(db, user.id)) continue;
    const [primary, ...aliases] = user.emails;
    await createUser(db, { id: user.id, email: primary, name: user.name, role: user.role, phone: user.phone, passwordHash });
    for (const alias of aliases) {
      await db.query(`INSERT INTO identity.user_emails (email, user_id) VALUES ($1, $2)`, [alias, user.id]);
    }
    console.log(`Tạo tài khoản ${user.emails.join(', ')} (${user.role})`);
  }
  for (const { id, ...address } of customerAddresses) {
    const exists = await db.query(`SELECT 1 FROM identity.shipping_addresses WHERE id = $1`, [id]);
    if (!exists.rowCount) await createAddress(db, 'usr-cust-01', address, id);
  }
  await seedShops(db);
  await seedCatalog(db);
  await seedVouchers(db);
  await seedMarketing(db);
  await seedSupport(db);
  await seedDeliveredOrder(db);
  console.log(`Xong. Mật khẩu mọi tài khoản demo: ${DEMO_PASSWORD}`);
} finally {
  await db.end();
}

async function seedCatalog(db: Db) {
  let added = 0;
  // Sản phẩm đầu danh sách được coi là mới nhất, để thứ tự hiển thị giữ như bản demo cũ.
  for (const [index, product] of MOCK_PRODUCTS.entries()) {
    const flash = product.isFlashSale && product.flashSalePrice ? product.flashSalePrice : null;
    const onHand = product.stockQuantity ?? (product.inStock ? 50 : 0);
    const { rowCount } = await db.query(`
      INSERT INTO catalog.products (id, seller_id, shop_name, title, price, flash_sale_price, flash_sale_slot, data, on_hand,
        created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() - make_interval(secs => $10))
      ON CONFLICT (id) DO NOTHING`,
    [product.id, product.sellerId, product.shopName, product.title, product.price, flash, flash ? FLASH_SALE_SLOTS[0] : null,
      displayData(product), onHand, index]);
    added += rowCount ?? 0;
  }
  console.log(`Danh mục: thêm ${added}/${MOCK_PRODUCTS.length} sản phẩm demo`);
}

/** Chiến dịch đẩy top cho các sản phẩm tài trợ của bản demo cũ và một đăng ký flash sale chờ duyệt. */
async function seedMarketing(db: Db) {
  for (const product of MOCK_PRODUCTS.filter(entry => entry.isSponsored && entry.sellerId)) {
    const { rowCount } = await db.query(`
      INSERT INTO promotions.boosts (product_id, seller_id, budget_daily, status) VALUES ($1, $2, $3, 'ACTIVE')
      ON CONFLICT (product_id) DO NOTHING`, [product.id, product.sellerId, product.boostBudgetDaily ?? 50_000]);
    if (rowCount) await setSponsored(db, product.id, true);
  }
  const { rowCount } = await db.query(`SELECT 1 FROM promotions.flash_sale_requests LIMIT 1`);
  const seller = await findUserById(db, 'usr-seller-01');
  const candidate = MOCK_PRODUCTS.find(entry => entry.sellerId === 'usr-seller-01' && !entry.isFlashSale && entry.inStock);
  if (!rowCount && seller && candidate) {
    await requestFlashSale(db, seller, {
      productId: candidate.id, slotName: FLASH_SALE_SLOTS[0], discountPercent: 20, quantityCommitted: 10,
    });
    console.log(`Flash sale: đăng ký demo chờ duyệt cho "${candidate.title}"`);
  }
}

/** Hai hội thoại hỗ trợ mẫu (giống bản demo cũ); không ghi đè nếu tài khoản đã có hội thoại. */
async function seedSupport(db: Db) {
  await seedConversation(db, 'usr-cust-01', [
    { sender: 'bot', senderName: 'NextCare Bot', minutesAgo: 35,
      text: 'Xin chào anh Mua! Tôi là Trợ lý CSKH tự động NextCare. Tôi có thể hỗ trợ gì cho anh hôm nay?' },
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 32,
      text: 'Cho mình hỏi đơn hàng Nồi chiên không dầu Philips của mình khi nào giao tới Cầu Giấy ạ?' },
    { sender: 'user', senderName: 'Nguyễn Văn Mua', minutesAgo: 30,
      text: 'Mình cần gặp tổng đài viên tư vấn trực tiếp để đổi địa chỉ giao hàng gấp!' },
  ], 1);
  await seedConversation(db, 'usr-seller-01', [
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 80,
      text: 'Chào Ban Quản Trị Sàn, shop mình muốn đăng ký tham gia chương trình Flash Sale sắp tới thì cần những điều kiện gì ạ?' },
    { sender: 'agent', senderName: 'Quản Trị Viên Sàn', minutesAgo: 77,
      text: 'Chào Shop Gia Dụng Việt! Điều kiện Flash Sale: giảm giá tối thiểu 15% và cam kết đủ số suất. Shop vào Marketing > Flash Sale để đăng ký, quản trị viên sẽ duyệt.' },
    { sender: 'user', senderName: 'Shop Gia Dụng Việt', minutesAgo: 75,
      text: 'Dạ cảm ơn Ban Quản Trị! Mình vừa thêm sản phẩm vào kho, nhờ Admin duyệt giùm nhé.' },
  ], 1);
}

// Cùng cách đặt mã như màn hình Marketing của người bán (SellerDashboard).
function shopPrefix(shopName: string) {
  return shopName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'SHOP';
}

async function seedVouchers(db: Db) {
  const window = { startsAt: '2026-11-01T00:00:00+07:00', endsAt: '2027-12-31T23:59:59+07:00' };
  const vouchers: Array<Omit<VoucherDto, 'status'>> = [
    { code: 'GIADUNG50K', title: 'Giảm 50.000₫ cho đơn từ 500k', discountType: 'FIXED', discountValue: 50_000,
      minOrderValue: 500_000, maxDiscountAmount: null, freeshipMaxAmount: null, usageLimit: 100, usedCount: 34,
      sellerId: null, shopName: null, ...window },
    { code: 'NEXTSHOP10', title: 'Giảm 10% tối đa 100.000₫ cho đơn từ 300k', discountType: 'PERCENT', discountValue: 10,
      minOrderValue: 300_000, maxDiscountAmount: 100_000, freeshipMaxAmount: null, usageLimit: 200, usedCount: 88,
      sellerId: null, shopName: null, ...window },
    { code: 'FREESHIP30K', title: 'Freeship hỗ trợ 30.000₫ phí ship cho đơn từ 150k', discountType: 'FREESHIP',
      discountValue: 30_000, minOrderValue: 150_000, maxDiscountAmount: null, freeshipMaxAmount: 30_000, usageLimit: 500,
      usedCount: 312, sellerId: null, shopName: null, ...window },
  ];
  const shops = new Map(MOCK_PRODUCTS.map(product => [product.sellerId!, product.shopName!]));
  for (const [sellerId, shopName] of shops) {
    const prefix = shopPrefix(shopName);
    vouchers.push(
      { code: `${prefix}50K`, title: 'Giảm 50.000₫ cho đơn từ 400k', discountType: 'FIXED', discountValue: 50_000,
        minOrderValue: 400_000, maxDiscountAmount: null, freeshipMaxAmount: null, usageLimit: 100, usedCount: 0,
        sellerId, shopName, ...window },
      { code: `${prefix}SHIP`, title: 'Freeship hỗ trợ 30k cho đơn từ 150k', discountType: 'FREESHIP', discountValue: 30_000,
        minOrderValue: 150_000, maxDiscountAmount: null, freeshipMaxAmount: 30_000, usageLimit: 300, usedCount: 0,
        sellerId, shopName, ...window },
    );
  }
  for (const voucher of vouchers) await upsertVoucher(db, voucher);
  console.log(`Voucher: ${vouchers.map(v => v.code).join(', ')}`);
}

/** Đơn đã giao của customer@ (như bản demo cũ) để thử luồng trả hàng. */
async function seedDeliveredOrder(db: Db) {
  const orderId = 'ord-init-01';
  if ((await db.query(`SELECT 1 FROM ordering.orders WHERE id = $1`, [orderId])).rowCount) return;
  const address = (await listAddresses(db, 'usr-cust-01')).find(entry => entry.id === 'addr-01');
  if (!address) return;
  await withTransaction(db, async client => {
    const product = (await lockProducts(client, ['shopee-philips-hd9280'])).get('shopee-philips-hd9280');
    if (!product) return;
    const checkoutId = randomUUID();
    const placedAt = '2026-11-12T09:30:00+07:00';
    await client.query(`INSERT INTO ordering.checkouts (id, buyer_id, created_at) VALUES ($1, 'usr-cust-01', $2)`,
      [checkoutId, placedAt]);
    await client.query(`
      INSERT INTO ordering.orders (id, order_number, checkout_id, buyer_id, seller_id, shop_name, status, payment_method,
        shipping_method, shipping_address, subtotal, shipping_fee, shipping_discount, total, delivery_estimate,
        created_at, updated_at)
      VALUES ($1, 'NX-2026-7842', $2, 'usr-cust-01', $3, $4, 'DELIVERED', 'COD', 'EXPRESS_2H', $5, $6, 30000, 30000, $6,
        'Đã giao thành công lúc 11:25 ngày 12/11/2026', $7, '2026-11-12T11:25:00+07:00')`,
    [orderId, checkoutId, product.seller_id, product.shop_name, address, product.price, placedAt]);
    await client.query(`
      INSERT INTO ordering.order_items (order_id, line_no, product_id, title, image, variant, unit_price, quantity, product)
      VALUES ($1, 1, $2, $3, $4, 'Bản Tiêu Chuẩn 6.5L', $5, 1, $6)`,
    [orderId, product.id, product.title, product.data.image ?? null, product.price, toProductDto(product)]);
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

/** Gian hàng của 4 người bán demo và hồ sơ mở shop đang chờ duyệt của customer@. */
async function seedShops(db: Db) {
  const shops = [
    { sellerId: 'usr-seller-01', shopName: 'Gia Dụng Thông Minh Việt', category: 'giadung', phone: '0912 888 777',
      rating: 4.9, isMall: true, joinedAt: '2026-11-10T09:00:00+07:00',
      description: 'Đồ gia dụng và thiết bị nhà bếp chính hãng.' },
    { sellerId: 'usr-seller-02', shopName: 'NextStreet Fashion Official', category: 'thoitrang', phone: '0933 666 888',
      rating: 4.95, isMall: true, joinedAt: '2026-11-12T09:00:00+07:00',
      description: 'Thời trang streetwear và sneaker chính hãng.' },
    { sellerId: 'usr-seller-03', shopName: 'TechZone Phụ Kiện & Điện Tử', category: 'dientu', phone: '0977 111 222',
      rating: 5, isMall: true, joinedAt: '2026-11-15T09:00:00+07:00',
      description: 'Thiết bị điện tử, tai nghe và phụ kiện công nghệ.' },
    { sellerId: 'usr-seller-04', shopName: 'NextTravel Balo & Tiện Ích', category: 'phukien', phone: '0944 555 333',
      rating: 4.85, isMall: false, joinedAt: '2026-11-18T09:00:00+07:00',
      description: 'Balo, túi xách và phụ kiện du lịch.' },
  ] as const;
  for (const shop of shops) await createShop(db, shop);

  const emails = await db.query<{ email: string; user_id: string }>(`SELECT email, user_id FROM identity.user_emails`);
  const userByEmail = new Map(emails.rows.map(row => [row.email, row.user_id]));
  for (const application of DEMO_SHOP_APPLICATIONS) {
    const userId = userByEmail.get(application.userEmail);
    if (!userId) continue;
    await db.query(`
      INSERT INTO shops.applications (id, user_id, shop_name, description, category, phone, tax_or_id, address,
        open_time, close_time)
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
      WHERE NOT EXISTS (SELECT 1 FROM shops.applications WHERE id = $1 OR (user_id = $2 AND status = 'PENDING'))`,
    [application.id, userId, application.shopName, application.description ?? '', application.category,
      application.phone.replace(/[\s.-]/g, ''), application.taxOrId, application.address,
      application.openTime ?? '08:00', application.closeTime ?? '22:00']);
  }
  console.log(`Gian hàng: ${shops.map(shop => shop.shopName).join(', ')}`);
}
