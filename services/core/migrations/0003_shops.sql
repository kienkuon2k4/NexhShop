-- Gian hàng và hồ sơ đăng ký mở gian hàng.
CREATE SCHEMA shops;

CREATE TABLE shops.applications (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  shop_name     TEXT NOT NULL,
  description   TEXT NOT NULL,
  category      TEXT NOT NULL,
  phone         TEXT NOT NULL,
  tax_or_id     TEXT NOT NULL,
  address       TEXT NOT NULL,
  open_time     TEXT NOT NULL,
  close_time    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reject_reason TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ,
  decided_by    TEXT
);
-- Mỗi người chỉ có một hồ sơ đang chờ duyệt.
CREATE UNIQUE INDEX applications_one_pending_per_user ON shops.applications (user_id) WHERE status = 'PENDING';
CREATE INDEX applications_status_idx ON shops.applications (status, created_at DESC);

-- Mỗi người bán có đúng một gian hàng; id gian hàng là id người bán.
CREATE TABLE shops.shops (
  seller_id      TEXT PRIMARY KEY,
  shop_name      TEXT NOT NULL,
  description    TEXT,
  category       TEXT NOT NULL,
  pickup_address TEXT,
  phone          TEXT,
  tax_or_id      TEXT,
  open_time      TEXT NOT NULL DEFAULT '08:00',
  close_time     TEXT NOT NULL DEFAULT '22:00',
  rating         NUMERIC(3, 2) NOT NULL DEFAULT 5 CHECK (rating BETWEEN 0 AND 5),
  is_mall        BOOLEAN NOT NULL DEFAULT false,
  application_id TEXT REFERENCES shops.applications (id),
  joined_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shops_name_unique ON shops.shops (lower(shop_name));
