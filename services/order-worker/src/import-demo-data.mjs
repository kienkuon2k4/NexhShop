import { randomBytes, scryptSync } from 'node:crypto';
import { resolve } from 'node:path';
// Tạm thời đọc dữ liệu demo từ apps/web. Giai đoạn 1 thay bằng seed PostgreSQL.
import { DEMO_BUYER_ORDERS, DEMO_SHOP_APPLICATIONS, INITIAL_USERS } from '../../../apps/web/src/data/demo-accounts.ts';
import { MOCK_PRODUCTS } from '../../../apps/web/src/data/mockData.ts';
import { OrderStore } from './order-store.mjs';

const store = new OrderStore(resolve(process.env.NEXTSHOP_DB_PATH ?? '.nextshop.sqlite'));
const DEMO_PASSWORD = '123456';
const seller = INITIAL_USERS['seller@nextshop.vn'];
const buyer = INITIAL_USERS['customer@nextshop.vn'];
const shopId = 'demo-catalog-shop';
const addressLabels = { 'NHÀ RIÊNG': 'HOME', 'CƠ QUAN': 'WORK', 'KHÁC': 'OTHER' };

function demoDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2})$/.exec(value);
  if (!match) throw new Error('Invalid demo order date');
  const [, day, month, year, time] = match;
  return new Date(`${year}-${month}-${day}T${time}:00+07:00`).toISOString();
}

try {
  store.transaction(() => {
    const db = store.db;
    const userExists = db.prepare('SELECT 1 FROM users WHERE id = ?');
    const addUser = db.prepare(`
      INSERT INTO users (id, email, display_name, password_hash, role, phone) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const addAddress = db.prepare(`
      INSERT INTO shipping_addresses
        (id, user_id, receiver_name, phone, address_line, ward, district, city, label, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `);
    for (const user of Object.values(INITIAL_USERS)) {
      if (!userExists.get(user.id)) {
        const salt = randomBytes(16).toString('hex');
        const hash = scryptSync(DEMO_PASSWORD, salt, 64).toString('hex');
        addUser.run(user.id, user.email, user.name, `scrypt:${salt}:${hash}`, user.role, user.phone ?? null);
      }
      for (const address of user.savedAddresses ?? []) {
        addAddress.run(address.id, user.id, address.receiverName, address.phone, address.addressLine,
          address.ward, address.district, address.city, addressLabels[address.label], Number(address.isDefault));
      }
    }
    db.prepare(`
      INSERT INTO shops (id, owner_id, name, category, phone)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `).run(shopId, seller.id, seller.shopInfo.shopName, seller.shopInfo.category, seller.phone);
    const addApplication = db.prepare(`
      INSERT INTO shop_applications (id, applicant_id, shop_name, category, phone, tax_or_id, pickup_address, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `);
    for (const application of DEMO_SHOP_APPLICATIONS) {
      addApplication.run(application.id, INITIAL_USERS[application.userEmail].id, application.shopName,
        application.category, application.phone, application.taxOrId, application.address, application.status);
    }

    const addProduct = db.prepare(`
      INSERT INTO products (id, shop_id, slug, category)
      VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `);
    const addVersion = db.prepare(`
      INSERT INTO product_versions (id, product_id, version, title, description, status, submitted_by)
      VALUES (?, ?, 1, ?, ?, 'PUBLISHED', ?) ON CONFLICT (id) DO NOTHING
    `);
    const addImage = db.prepare(`
      INSERT INTO product_images (version_id, position, image_url)
      VALUES (?, ?, ?) ON CONFLICT (version_id, position) DO NOTHING
    `);
    const addSku = db.prepare(`
      INSERT INTO product_skus (sku, product_id, variant_name, price_vnd)
      VALUES (?, ?, ?, ?) ON CONFLICT (sku) DO NOTHING
    `);
    const addStock = db.prepare(`
      INSERT INTO inventory (sku, shop_id, on_hand) VALUES (?, ?, ?) ON CONFLICT (sku) DO NOTHING
    `);
    const products = new Map(MOCK_PRODUCTS.map(product => [product.id, product]));
    for (const product of products.values()) {
      const versionId = `demo:${product.id}:1`;
      const inserted = addProduct.run(product.id, shopId, product.slug, product.category);
      if (!inserted.changes) continue;
      addVersion.run(versionId, product.id, product.title,
        [product.fullDescription, ...(product.bulletPoints ?? [])].filter(Boolean).join('\n'), seller.id);
      const images = [...new Set([product.image, ...(product.gallery ?? [])].filter(Boolean))];
      images.forEach((url, index) => addImage.run(versionId, index, url));
      addSku.run(product.id, product.id, null, product.price);
      product.variants?.options.forEach((option, index) => {
        addSku.run(`${product.id}:variant:${index + 1}`, product.id, option.label, option.price);
      });
      // The fixture only specifies quantities at product level.
      if (product.stockQuantity !== undefined) addStock.run(product.id, shopId, product.stockQuantity);
    }

    const addOrder = db.prepare(`
      INSERT INTO order_requests (id, buyer_id, shop_id, items, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING
    `);
    const addItem = db.prepare(`
      INSERT INTO order_items (id, order_id, sku, quantity, unit_price_vnd) VALUES (?, ?, ?, ?, ?)
    `);
    for (const order of DEMO_BUYER_ORDERS) {
      const lines = order.items.map(item => {
        const options = products.get(item.product.id)?.variants?.options ?? [];
        const index = options.findIndex(option => option.label === item.selectedVariant);
        return {
          sku: index < 0 ? item.product.id : `${item.product.id}:variant:${index + 1}`,
          quantity: item.quantity,
          price: item.product.price,
        };
      });
      const createdAt = demoDate(order.createdAt);
      if (!addOrder.run(order.id, buyer.id, shopId, JSON.stringify(lines), order.status, createdAt).changes) continue;
      lines.forEach(({ sku, quantity, price }, index) => {
        addItem.run(`${order.id}:${index + 1}`, order.id, sku, quantity, price);
      });
      db.prepare('INSERT INTO order_events (order_id, actor_id, status, created_at) VALUES (?, ?, ?, ?)')
        .run(order.id, buyer.id, order.status, createdAt);
    }
  });
  console.table(store.db.prepare(`
    SELECT 'users' AS table_name, COUNT(*) AS records FROM users
    UNION ALL SELECT 'shipping_addresses', COUNT(*) FROM shipping_addresses
    UNION ALL SELECT 'shops', COUNT(*) FROM shops
    UNION ALL SELECT 'shop_applications', COUNT(*) FROM shop_applications
    UNION ALL SELECT 'products', COUNT(*) FROM products
    UNION ALL SELECT 'product_versions', COUNT(*) FROM product_versions
    UNION ALL SELECT 'product_images', COUNT(*) FROM product_images
    UNION ALL SELECT 'product_skus', COUNT(*) FROM product_skus
    UNION ALL SELECT 'inventory', COUNT(*) FROM inventory
    UNION ALL SELECT 'order_requests', COUNT(*) FROM order_requests
    UNION ALL SELECT 'order_items', COUNT(*) FROM order_items
    UNION ALL SELECT 'order_events', COUNT(*) FROM order_events
  `).all());
} finally {
  store.close();
}
