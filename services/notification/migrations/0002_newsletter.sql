-- Người đăng ký nhận bản tin (không cần tài khoản). Double opt-in: chỉ SUBSCRIBED mới được gửi bản tin.
-- PENDING: chờ bấm link xác nhận; SUBSCRIBED: đã xác nhận; UNSUBSCRIBED: đã hủy.
CREATE TABLE notification.newsletter_subscribers (
  email              TEXT PRIMARY KEY,
  status             TEXT NOT NULL CHECK (status IN ('PENDING', 'SUBSCRIBED', 'UNSUBSCRIBED')),
  -- Chỉ lưu hash của token xác nhận (hết hạn sau 24 giờ).
  confirm_token_hash TEXT UNIQUE,
  confirm_expires_at TIMESTAMPTZ,
  -- Token hủy lưu nguyên dạng để gắn link hủy vào mọi bản tin sau này; token này chỉ cho phép hủy đăng ký.
  unsubscribe_token  TEXT NOT NULL UNIQUE,
  last_requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at       TIMESTAMPTZ,
  unsubscribed_at    TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX newsletter_subscribed_idx ON notification.newsletter_subscribers (confirmed_at) WHERE status = 'SUBSCRIBED';
