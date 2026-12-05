-- Flash sale, đẩy top, phí sàn.

-- Flash sale đang chạy: khung giờ và số suất còn lại (NULL: không giới hạn, như dữ liệu demo cũ).
ALTER TABLE catalog.products
  ADD COLUMN flash_sale_slot  TEXT,
  ADD COLUMN flash_sale_quota INTEGER CHECK (flash_sale_quota >= 0),
  ADD COLUMN is_sponsored     BOOLEAN NOT NULL DEFAULT false;

-- Người bán đăng ký flash sale, quản trị viên duyệt.
CREATE TABLE promotions.flash_sale_requests (
  id                 TEXT PRIMARY KEY,
  seller_id          TEXT NOT NULL,
  shop_name          TEXT NOT NULL,
  product_id         TEXT NOT NULL,
  product_title      TEXT NOT NULL,
  product_image      TEXT,
  slot_name          TEXT NOT NULL,
  original_price     BIGINT NOT NULL CHECK (original_price > 0),
  discount_percent   INTEGER NOT NULL CHECK (discount_percent BETWEEN 5 AND 90),
  flash_price        BIGINT NOT NULL CHECK (flash_price > 0),
  quantity_committed INTEGER NOT NULL CHECK (quantity_committed > 0),
  sold_count         INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  status             TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'ENDED')),
  reject_reason      TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at         TIMESTAMPTZ,
  decided_by         TEXT
);
-- Mỗi sản phẩm chỉ có một đăng ký đang chờ và một flash sale đang chạy.
CREATE UNIQUE INDEX flash_sale_one_pending ON promotions.flash_sale_requests (product_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX flash_sale_one_running ON promotions.flash_sale_requests (product_id) WHERE status = 'APPROVED';
CREATE INDEX flash_sale_seller_idx ON promotions.flash_sale_requests (seller_id, created_at DESC);

-- Đẩy top: mỗi sản phẩm một chiến dịch.
CREATE TABLE promotions.boosts (
  product_id   TEXT PRIMARY KEY,
  seller_id    TEXT NOT NULL,
  budget_daily BIGINT NOT NULL CHECK (budget_daily > 0),
  status       TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PAUSED')),
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX boosts_seller_idx ON promotions.boosts (seller_id);

ALTER TABLE promotions.vouchers ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Phí sàn: một dòng cấu hình; mỗi đơn chốt tỉ lệ lúc đặt để đổi tỉ lệ không làm sai đơn cũ.
CREATE SCHEMA finance;
CREATE TABLE finance.settings (
  id              BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  commission_rate NUMERIC(4, 1) NOT NULL CHECK (commission_rate BETWEEN 0 AND 50),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by      TEXT
);
INSERT INTO finance.settings (commission_rate) VALUES (8);

ALTER TABLE ordering.orders ADD COLUMN commission_rate NUMERIC(4, 1) NOT NULL DEFAULT 8;
