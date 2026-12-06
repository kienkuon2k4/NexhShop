-- Service notification: thông báo trong ứng dụng (mỗi người một hộp thư) và email gửi qua nhà cung cấp (Resend).
CREATE SCHEMA notification;

-- id tăng dần: client SSE gửi lại Last-Event-ID để nhận các thông báo lỡ khi mất kết nối.
CREATE TABLE notification.notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  link       TEXT,
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notification.notifications (user_id, id DESC);
CREATE INDEX notifications_unread_idx ON notification.notifications (user_id) WHERE read_at IS NULL;

-- Email chờ gửi (ghi cùng transaction với thông báo, tiến trình gửi riêng thử lại khi nhà cung cấp lỗi).
-- PENDING: chờ gửi; SENT: đã gửi; SKIPPED: không gửi (không có email, chưa cấu hình nhà cung cấp); FAILED: bỏ cuộc.
CREATE TABLE notification.emails (
  id              UUID PRIMARY KEY,
  notification_id BIGINT NOT NULL REFERENCES notification.notifications (id),
  user_id         TEXT NOT NULL,
  to_email        TEXT,
  subject         TEXT NOT NULL,
  html            TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('PENDING', 'SENT', 'SKIPPED', 'FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error      TEXT,
  provider_id     TEXT,
  sent_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX emails_due_idx ON notification.emails (next_attempt_at) WHERE status = 'PENDING';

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
