-- Danh mục sản phẩm và tồn kho.
CREATE SCHEMA catalog;

CREATE TABLE catalog.products (
  id                  TEXT PRIMARY KEY,
  seller_id           TEXT NOT NULL,
  shop_name           TEXT NOT NULL,
  title               TEXT NOT NULL,
  price               BIGINT NOT NULL CHECK (price > 0),
  -- Giá flash sale do quản trị viên duyệt; NULL khi không chạy flash sale.
  flash_sale_price    BIGINT CHECK (flash_sale_price > 0),
  -- Dữ liệu hiển thị (ảnh, mô tả, thông số...). Các trường quản lý ở cột riêng không được đọc từ đây.
  data                JSONB NOT NULL,
  on_hand             INTEGER NOT NULL CHECK (on_hand >= 0),
  -- Số đã giữ cho đơn chưa giao. Còn bán được = on_hand - reserved.
  reserved            INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Xóa mềm để đơn hàng cũ vẫn tham chiếu được.
  deleted_at          TIMESTAMPTZ
);
CREATE INDEX products_seller_idx ON catalog.products (seller_id) WHERE deleted_at IS NULL;

-- Voucher toàn sàn (seller_id NULL) và voucher của shop.
CREATE SCHEMA promotions;

CREATE TABLE promotions.vouchers (
  code                TEXT PRIMARY KEY CHECK (code = upper(code)),
  title               TEXT NOT NULL,
  seller_id           TEXT,
  shop_name           TEXT,
  discount_type       TEXT NOT NULL CHECK (discount_type IN ('FIXED', 'PERCENT', 'FREESHIP')),
  discount_value      BIGINT NOT NULL CHECK (discount_value > 0),
  min_order_value     BIGINT NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
  max_discount_amount BIGINT,
  freeship_max_amount BIGINT,
  usage_limit         INTEGER NOT NULL CHECK (usage_limit >= 0),
  used_count          INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at           TIMESTAMPTZ NOT NULL,
  ends_at             TIMESTAMPTZ NOT NULL,
  status              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'EXPIRED')),
  CHECK (discount_type <> 'PERCENT' OR discount_value <= 100)
);

-- Đơn hàng: mỗi lần đặt (checkout) tách thành một đơn cho mỗi shop.
CREATE SCHEMA ordering;

CREATE SEQUENCE ordering.order_number_seq;

CREATE TABLE ordering.orders (
  id                TEXT PRIMARY KEY,
  order_number      TEXT NOT NULL UNIQUE,
  checkout_id       UUID NOT NULL,
  buyer_id          TEXT NOT NULL,
  seller_id         TEXT NOT NULL,
  shop_name         TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('PENDING', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
  payment_method    TEXT NOT NULL CHECK (payment_method IN ('COD', 'VIETQR', 'CARD')),
  shipping_method   TEXT NOT NULL CHECK (shipping_method IN ('EXPRESS_2H', 'STANDARD')),
  shipping_address  JSONB NOT NULL,
  note              TEXT,
  subtotal          BIGINT NOT NULL CHECK (subtotal >= 0),
  shipping_fee      BIGINT NOT NULL CHECK (shipping_fee >= 0),
  discount          BIGINT NOT NULL DEFAULT 0 CHECK (discount >= 0),
  shipping_discount BIGINT NOT NULL DEFAULT 0 CHECK (shipping_discount >= 0),
  total             BIGINT NOT NULL CHECK (total >= 0),
  voucher_code      TEXT,
  delivery_estimate TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (checkout_id, seller_id)
);
CREATE INDEX orders_buyer_idx ON ordering.orders (buyer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON ordering.orders (seller_id, created_at DESC);

-- Một lần đặt hàng thuộc về đúng một người mua (chống dùng lại checkout_id của người khác).
CREATE TABLE ordering.checkouts (
  id         UUID PRIMARY KEY,
  buyer_id   TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ordering.order_items (
  order_id   TEXT NOT NULL REFERENCES ordering.orders (id) ON DELETE CASCADE,
  line_no    INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  title      TEXT NOT NULL,
  image      TEXT,
  variant    TEXT,
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  product    JSONB NOT NULL,
  PRIMARY KEY (order_id, line_no)
);

CREATE TABLE ordering.order_events (
  id       BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES ordering.orders (id) ON DELETE CASCADE,
  type     TEXT NOT NULL,
  label    TEXT NOT NULL,
  actor    TEXT NOT NULL CHECK (actor IN ('BUYER', 'SELLER', 'SYSTEM')),
  actor_id TEXT,
  status   TEXT,
  note     TEXT,
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON ordering.order_events (order_id, id);

CREATE TABLE ordering.returns (
  id            TEXT PRIMARY KEY,
  order_id      TEXT NOT NULL REFERENCES ordering.orders (id) ON DELETE CASCADE,
  status        TEXT NOT NULL CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED')),
  reason        TEXT NOT NULL,
  note          TEXT,
  refund_amount BIGINT NOT NULL CHECK (refund_amount >= 0),
  seller_note   TEXT,
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at   TIMESTAMPTZ
);
-- Mỗi đơn có tối đa một yêu cầu trả hàng chưa bị từ chối.
CREATE UNIQUE INDEX returns_one_active_per_order ON ordering.returns (order_id) WHERE status <> 'REJECTED';

CREATE TABLE ordering.return_items (
  return_id  TEXT NOT NULL REFERENCES ordering.returns (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  title      TEXT NOT NULL,
  image      TEXT,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (return_id, product_id)
);
