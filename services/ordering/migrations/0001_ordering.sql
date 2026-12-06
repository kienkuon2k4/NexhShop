-- Service ordering: lần đặt hàng, đơn hàng (mỗi shop một đơn), nhật ký, trả hàng. Tồn kho thuộc core.
CREATE SCHEMA ordering;

CREATE SEQUENCE ordering.order_number_seq;

-- Một lần bấm đặt hàng. PROCESSING: chờ kho giữ hàng; COMPLETED: đã tạo đơn; REJECTED: kho từ chối.
CREATE TABLE ordering.checkouts (
  id               UUID PRIMARY KEY,
  buyer_id         TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('PROCESSING', 'COMPLETED', 'REJECTED')),
  payment_method   TEXT NOT NULL CHECK (payment_method IN ('COD', 'VIETQR', 'CARD')),
  shipping_method  TEXT NOT NULL CHECK (shipping_method IN ('EXPRESS_2H', 'STANDARD')),
  shipping_address JSONB NOT NULL,
  note             TEXT,
  -- Giỏ hàng gửi cho kho (sản phẩm, số lượng, phân loại, voucher, tổng tiền client thấy).
  request          JSONB NOT NULL,
  error            JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX checkouts_buyer_idx ON ordering.checkouts (buyer_id, created_at DESC);

CREATE TABLE ordering.orders (
  id                TEXT PRIMARY KEY,
  order_number      TEXT NOT NULL UNIQUE,
  checkout_id       UUID NOT NULL REFERENCES ordering.checkouts (id),
  buyer_id          TEXT NOT NULL,
  seller_id         TEXT NOT NULL,
  shop_name         TEXT NOT NULL,
  status            TEXT NOT NULL
    CHECK (status IN ('AWAITING_PAYMENT', 'PENDING', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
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
  commission_rate   NUMERIC(5, 2) NOT NULL DEFAULT 8,
  delivery_estimate TEXT NOT NULL,
  -- Hạn thanh toán của đơn trả trước; quá hạn thì tự hủy.
  payment_due_at    TIMESTAMPTZ,
  paid_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (checkout_id, seller_id)
);
CREATE INDEX orders_buyer_idx ON ordering.orders (buyer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON ordering.orders (seller_id, created_at DESC);
CREATE INDEX orders_payment_due_idx ON ordering.orders (payment_due_at) WHERE status = 'AWAITING_PAYMENT';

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

-- Sự kiện giữa các service (xem packages/platform/src/messaging.ts).
CREATE SCHEMA messaging;
CREATE TABLE messaging.outbox (
  id           UUID PRIMARY KEY,
  type         TEXT NOT NULL,
  envelope     JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  attempts     INTEGER NOT NULL DEFAULT 0,
  last_error   TEXT
);
CREATE INDEX outbox_unpublished_idx ON messaging.outbox (created_at, id) WHERE published_at IS NULL;

CREATE TABLE messaging.inbox (
  consumer     TEXT NOT NULL,
  message_id   UUID NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, message_id)
);
