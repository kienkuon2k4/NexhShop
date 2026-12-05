-- Đánh giá sản phẩm, hàng đợi kiểm duyệt nội dung, hội thoại hỗ trợ.

CREATE SCHEMA reviews;
CREATE TABLE reviews.reviews (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  user_name  TEXT NOT NULL,
  rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Mỗi người mua đánh giá một sản phẩm một lần.
  UNIQUE (product_id, user_id)
);
CREATE INDEX reviews_product_idx ON reviews.reviews (product_id, created_at DESC);

-- Nội dung bị kiểm duyệt tự động gắn cờ, chờ quản trị viên quyết định.
CREATE SCHEMA moderation;
CREATE TABLE moderation.entries (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('product', 'review')),
  action       TEXT CHECK (action IN ('create', 'edit')),
  target_id    TEXT NOT NULL,
  submitted_by TEXT NOT NULL,
  payload      JSONB NOT NULL,
  categories   TEXT[] NOT NULL DEFAULT '{}',
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reason       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ,
  decided_by   TEXT
);
-- Mỗi người chỉ có một bản chờ duyệt cho cùng một sản phẩm / đánh giá.
CREATE UNIQUE INDEX entries_one_pending ON moderation.entries (kind, target_id, submitted_by) WHERE status = 'PENDING';
CREATE INDEX entries_status_idx ON moderation.entries (status, created_at DESC);

-- Hỗ trợ khách hàng: mỗi tài khoản một hội thoại với ban quản trị.
CREATE SCHEMA support;
CREATE TABLE support.conversations (
  user_id            TEXT PRIMARY KEY,
  agent_requested    BOOLEAN NOT NULL DEFAULT false,
  unread_for_admin   INTEGER NOT NULL DEFAULT 0 CHECK (unread_for_admin >= 0),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX conversations_updated_idx ON support.conversations (updated_at DESC);

CREATE TABLE support.messages (
  id          BIGSERIAL PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES support.conversations (user_id) ON DELETE CASCADE,
  sender      TEXT NOT NULL CHECK (sender IN ('user', 'agent', 'bot')),
  sender_id   TEXT,
  sender_name TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation_idx ON support.messages (user_id, id);
