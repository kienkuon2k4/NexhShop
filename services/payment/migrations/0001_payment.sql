-- Service payment: thu tiền chuyển khoản VietQR cho lần đặt hàng, ghi nhận giao dịch ngân hàng, đối soát.
CREATE SCHEMA payment;

-- Mã đơn gửi cổng thanh toán (payOS cần số nguyên); nội dung chuyển khoản sinh từ mã này.
CREATE SEQUENCE payment.order_code_seq START 100001;

-- Một yêu cầu thu tiền cho một lần đặt hàng (gồm các đơn của nhiều shop).
-- PENDING: chờ tiền; PAID: đã nhận đủ; EXPIRED: quá hạn chưa đủ tiền;
-- REFUND_REQUIRED: tiền về nhưng đơn đã hủy (hoàn tiền thủ công).
CREATE TABLE payment.intents (
  checkout_id     UUID PRIMARY KEY,
  order_code      BIGINT NOT NULL UNIQUE,
  buyer_id        TEXT NOT NULL,
  amount          BIGINT NOT NULL CHECK (amount > 0),
  -- Tiền đã nhận = max(tổng giao dịch webhook, số cổng báo khi đối soát hỏi lại): webhook đến muộn sau khi đối soát
  -- đã ghi nhận thì không bị tính hai lần.
  amount_received BIGINT NOT NULL DEFAULT 0,
  amount_reported BIGINT NOT NULL DEFAULT 0,
  amount_paid     BIGINT NOT NULL DEFAULT 0,
  status          TEXT NOT NULL CHECK (status IN ('PENDING', 'PAID', 'EXPIRED', 'REFUND_REQUIRED')),
  provider        TEXT NOT NULL,
  -- Nội dung chuyển khoản (ngắn: ngân hàng không liên kết payOS chỉ giữ 9 ký tự).
  description     TEXT NOT NULL,
  order_numbers   TEXT[] NOT NULL,
  bank_bin        TEXT NOT NULL,
  account_number  TEXT NOT NULL,
  account_name    TEXT NOT NULL,
  -- Chuỗi VietQR (EMVCo) để vẽ mã QR, và trang thanh toán của cổng (nếu có).
  qr_code         TEXT NOT NULL,
  checkout_url    TEXT,
  payment_link_id TEXT,
  due_at          TIMESTAMPTZ NOT NULL,
  paid_at         TIMESTAMPTZ,
  refund_reason   TEXT,
  -- Quản trị viên đã xử lý (hoàn tiền, đối chiếu) vấn đề của yêu cầu này.
  resolved_at     TIMESTAMPTZ,
  resolved_by     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX intents_pending_idx ON payment.intents (due_at) WHERE status = 'PENDING';

-- Giao dịch ngân hàng nhận qua webhook (hoặc đối soát). Một mã giao dịch chỉ được ghi một lần (webhook gửi lại).
-- outcome: APPLIED (tính vào yêu cầu), UNMATCHED (không khớp yêu cầu nào), LATE (yêu cầu đã hết hạn/hủy),
-- EXTRA (yêu cầu đã đủ tiền) — các loại khác APPLIED cần quản trị viên xử lý.
CREATE TABLE payment.transactions (
  id           UUID PRIMARY KEY,
  provider     TEXT NOT NULL,
  reference    TEXT NOT NULL,
  order_code   BIGINT,
  checkout_id  UUID REFERENCES payment.intents (checkout_id),
  amount       BIGINT NOT NULL,
  description  TEXT NOT NULL,
  outcome      TEXT NOT NULL CHECK (outcome IN ('APPLIED', 'UNMATCHED', 'LATE', 'EXTRA')),
  occurred_at  TIMESTAMPTZ NOT NULL,
  raw          JSONB NOT NULL,
  resolved_at  TIMESTAMPTZ,
  resolved_by  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, reference)
);
CREATE INDEX transactions_open_idx ON payment.transactions (created_at) WHERE outcome <> 'APPLIED' AND resolved_at IS NULL;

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
