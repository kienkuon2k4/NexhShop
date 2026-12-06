-- Quyết toán cho shop: sổ cái (mỗi khoản cộng/trừ vào số dư của shop) và lệnh chi trả.
-- Đơn giao thành công: SALE (+ tiền người mua trả cho đơn) và COMMISSION (− phí sàn trên tiền hàng).
-- Trả hàng được duyệt: REFUND (− tiền hoàn) và COMMISSION_REFUND (+ phí sàn của phần hoàn).
CREATE TABLE payment.payouts (
  id             UUID PRIMARY KEY,
  seller_id      TEXT NOT NULL,
  amount         BIGINT NOT NULL CHECK (amount > 0),
  status         TEXT NOT NULL CHECK (status IN ('PENDING', 'PAID', 'CANCELLED')),
  bank_reference TEXT,
  created_by     TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at        TIMESTAMPTZ,
  paid_by        TEXT
);
-- Mỗi shop chỉ một lệnh chi đang chờ: tránh lập hai lệnh cho cùng số dư.
CREATE UNIQUE INDEX payouts_one_pending_idx ON payment.payouts (seller_id) WHERE status = 'PENDING';

CREATE TABLE payment.ledger (
  id             UUID PRIMARY KEY,
  seller_id      TEXT NOT NULL,
  shop_name      TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('SALE', 'COMMISSION', 'REFUND', 'COMMISSION_REFUND')),
  -- Mã đơn (SALE, COMMISSION) hoặc mã trả hàng (REFUND, COMMISSION_REFUND): sự kiện gửi lại không ghi hai lần.
  ref            TEXT NOT NULL,
  order_id       TEXT NOT NULL,
  order_number   TEXT NOT NULL,
  amount         BIGINT NOT NULL,
  payment_method TEXT NOT NULL,
  -- Thời điểm khoản này được rút (khoản trừ: ngay lập tức).
  available_at   TIMESTAMPTZ NOT NULL,
  payout_id      UUID REFERENCES payment.payouts (id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, ref)
);
CREATE INDEX ledger_seller_idx ON payment.ledger (seller_id, created_at DESC);
CREATE INDEX ledger_unpaid_idx ON payment.ledger (seller_id, available_at) WHERE payout_id IS NULL;
