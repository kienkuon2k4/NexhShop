-- Chat giữa người mua và shop: mỗi cặp (người mua, người bán) một cuộc trò chuyện, người mua mở đầu.
CREATE SCHEMA shop_chat;

CREATE TABLE shop_chat.chats (
  id              BIGSERIAL PRIMARY KEY,
  buyer_id        TEXT NOT NULL,
  seller_id       TEXT NOT NULL,
  -- Mỗi bên đã đọc tới tin nào (id tin nhắn); số chưa đọc tính từ đây.
  buyer_read_id   BIGINT NOT NULL DEFAULT 0,
  seller_read_id  BIGINT NOT NULL DEFAULT 0,
  last_message_id BIGINT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (buyer_id, seller_id),
  CHECK (buyer_id <> seller_id)
);
CREATE INDEX chats_buyer_idx ON shop_chat.chats (buyer_id, updated_at DESC);
CREATE INDEX chats_seller_idx ON shop_chat.chats (seller_id, updated_at DESC);

CREATE TABLE shop_chat.messages (
  id         BIGSERIAL PRIMARY KEY,
  chat_id    BIGINT NOT NULL REFERENCES shop_chat.chats (id) ON DELETE CASCADE,
  sender     TEXT NOT NULL CHECK (sender IN ('BUYER', 'SELLER')),
  text       TEXT NOT NULL,
  -- Sản phẩm đang hỏi, chụp lúc gửi: {id, title, slug, image}.
  product    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_chat_idx ON shop_chat.messages (chat_id, id);
