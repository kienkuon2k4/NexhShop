-- NextShop SQLite schema.
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('CUSTOMER', 'SELLER', 'ADMIN')),
  phone TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shipping_addresses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line TEXT NOT NULL,
  ward TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  label TEXT NOT NULL CHECK (label IN ('HOME', 'WORK', 'OTHER')),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1))
);

CREATE TABLE IF NOT EXISTS shop_applications (
  id TEXT PRIMARY KEY NOT NULL,
  applicant_id TEXT NOT NULL REFERENCES users(id),
  shop_name TEXT NOT NULL,
  category TEXT NOT NULL,
  phone TEXT NOT NULL,
  tax_or_id TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT,
  decided_by TEXT REFERENCES users(id),
  decision_reason TEXT
);

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  application_id TEXT UNIQUE REFERENCES shop_applications(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  phone TEXT,
  pickup_address TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  slug TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  archived_at TEXT,
  UNIQUE (shop_id, slug)
);

CREATE TABLE IF NOT EXISTS product_versions (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  version INTEGER NOT NULL CHECK (version >= 1),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PUBLISHED', 'REJECTED', 'SUPERSEDED')),
  submitted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (product_id, version)
);

CREATE TABLE IF NOT EXISTS product_images (
  version_id TEXT NOT NULL REFERENCES product_versions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  image_url TEXT NOT NULL,
  PRIMARY KEY (version_id, position)
);

CREATE TABLE IF NOT EXISTS product_skus (
  sku TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  variant_name TEXT,
  price_vnd INTEGER NOT NULL CHECK (price_vnd >= 0),
  supplier_lead_days INTEGER NOT NULL DEFAULT 0 CHECK (supplier_lead_days >= 0),
  safety_stock INTEGER NOT NULL DEFAULT 0 CHECK (safety_stock >= 0)
);

-- These three tables retain their original structure for existing workers.
CREATE TABLE IF NOT EXISTS inventory (
  sku TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  on_hand INTEGER NOT NULL CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND on_hand)
);

CREATE TABLE IF NOT EXISTS order_requests (
  id TEXT PRIMARY KEY,
  buyer_id TEXT NOT NULL,
  shop_id TEXT NOT NULL,
  items TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'OUT_OF_STOCK', 'PENDING', 'PACKING',
                      'SHIPPED', 'DELIVERED', 'CANCELLED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES order_requests(id),
  actor_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY NOT NULL,
  order_id TEXT NOT NULL REFERENCES order_requests(id),
  sku TEXT NOT NULL REFERENCES product_skus(sku),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_vnd INTEGER NOT NULL CHECK (unit_price_vnd >= 0),
  cancelled_quantity INTEGER NOT NULL DEFAULT 0 CHECK (cancelled_quantity BETWEEN 0 AND quantity),
  cancellation_reason TEXT
);

CREATE TABLE IF NOT EXISTS order_returns (
  id TEXT PRIMARY KEY NOT NULL,
  order_item_id TEXT NOT NULL REFERENCES order_items(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'APPROVED', 'RECEIVED', 'COMPLETED', 'REJECTED')),
  restocked_quantity INTEGER NOT NULL DEFAULT 0 CHECK (restocked_quantity BETWEEN 0 AND quantity),
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS stock_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  sku TEXT NOT NULL REFERENCES inventory(sku),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'EXPECTED'
    CHECK (status IN ('EXPECTED', 'RECEIVED', 'CANCELLED')),
  expected_at TEXT,
  received_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS sale_campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS sale_campaign_skus (
  campaign_id TEXT NOT NULL REFERENCES sale_campaigns(id) ON DELETE CASCADE,
  sku TEXT NOT NULL REFERENCES product_skus(sku),
  expected_demand_multiplier REAL CHECK (expected_demand_multiplier > 0),
  PRIMARY KEY (campaign_id, sku)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY NOT NULL,
  order_item_id TEXT NOT NULL UNIQUE REFERENCES order_items(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PUBLISHED', 'REJECTED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_cases (
  id TEXT PRIMARY KEY NOT NULL,
  product_version_id TEXT REFERENCES product_versions(id),
  review_id TEXT REFERENCES reviews(id),
  ai_model TEXT,
  ai_flagged INTEGER CHECK (ai_flagged IN (0, 1)),
  ai_categories_json TEXT CHECK (ai_categories_json IS NULL OR json_valid(ai_categories_json)),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decided_by TEXT REFERENCES users(id),
  decision_reason TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((product_version_id IS NULL) <> (review_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_shop_application
  ON shop_applications(applicant_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX IF NOT EXISTS one_default_shipping_address
  ON shipping_addresses(user_id) WHERE is_default = 1;
CREATE UNIQUE INDEX IF NOT EXISTS one_published_product_version
  ON product_versions(product_id) WHERE status = 'PUBLISHED';
CREATE INDEX IF NOT EXISTS order_requests_shop_date
  ON order_requests(shop_id, created_at);
CREATE INDEX IF NOT EXISTS order_items_sku ON order_items(sku);
CREATE INDEX IF NOT EXISTS order_returns_item ON order_returns(order_item_id);
CREATE INDEX IF NOT EXISTS moderation_cases_status_date ON moderation_cases(status, created_at);

COMMIT;
