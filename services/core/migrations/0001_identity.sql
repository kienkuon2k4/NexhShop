-- Module identity: tài khoản, email đăng nhập, sổ địa chỉ.
-- Phiên đăng nhập nằm trong Redis, không lưu ở đây.
CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE identity.users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('CUSTOMER', 'SELLER', 'ADMIN')),
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Một tài khoản có thể đăng nhập bằng nhiều email; đúng một email là chính.
-- Email lưu ở dạng chữ thường (API chuẩn hóa trước khi ghi).
CREATE TABLE identity.user_emails (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  user_id TEXT NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX user_emails_one_primary ON identity.user_emails (user_id) WHERE is_primary;
CREATE INDEX user_emails_user ON identity.user_emails (user_id);

CREATE TABLE identity.shipping_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  receiver_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line TEXT NOT NULL,
  ward TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  label TEXT NOT NULL CHECK (label IN ('HOME', 'WORK', 'OTHER')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shipping_addresses_one_default ON identity.shipping_addresses (user_id) WHERE is_default;
CREATE INDEX shipping_addresses_user ON identity.shipping_addresses (user_id, created_at);
