-- Khóa ký token nội bộ (ES256). Tạo tự động ở lần khởi động đầu nếu không cấu hình JWT_PRIVATE_KEY,
-- dùng chung cho mọi instance của identity. Khóa cũ giữ lại (retired_at) để token đang lưu hành vẫn xác minh được.
CREATE TABLE identity.signing_keys (
  kid         TEXT PRIMARY KEY,
  private_pem TEXT NOT NULL,
  public_jwk  JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  retired_at  TIMESTAMPTZ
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
