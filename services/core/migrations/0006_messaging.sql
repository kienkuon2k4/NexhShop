-- Sự kiện giữa các service (xem packages/platform/src/messaging.ts).
-- Bảng identity.* cũ (trước khi tách service identity) không còn được core dùng; dữ liệu đã chép sang
-- database của identity bằng services/identity/src/scripts/import-from-core.ts. Không xóa tự động ở đây.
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
