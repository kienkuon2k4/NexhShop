-- Khoản phải hoàn cho người mua: đơn đã thanh toán trước (VietQR, thẻ) rồi bị hủy. Mỗi đơn một khoản.
-- Quản trị viên hoàn tiền ngoài hệ thống rồi đánh dấu đã xử lý (resolved_at).
CREATE TABLE payment.refunds (
  order_id       TEXT PRIMARY KEY,
  checkout_id    UUID NOT NULL,
  order_number   TEXT NOT NULL,
  buyer_id       TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  amount         BIGINT NOT NULL CHECK (amount > 0),
  reason         TEXT NOT NULL,
  resolved_at    TIMESTAMPTZ,
  resolved_by    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refunds_open_idx ON payment.refunds (created_at) WHERE resolved_at IS NULL;
