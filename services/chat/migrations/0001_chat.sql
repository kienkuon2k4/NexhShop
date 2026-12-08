-- Service chat: hội thoại hỗ trợ giữa người dùng và ban quản trị sàn (trước đây nằm trong core, schema support).
-- Dữ liệu cũ chuyển sang bằng `npm run import:core -w @nextshop/chat` (giữ nguyên id tin nhắn).
CREATE SCHEMA support;

-- Mỗi tài khoản một hội thoại với ban quản trị.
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
