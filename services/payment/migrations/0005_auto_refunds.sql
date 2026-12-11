-- Hoàn tiền tự động. Tài khoản ngân hàng người mua muốn nhận tiền hoàn (đơn trả tiền mặt không biết tài khoản nào).
CREATE TABLE payment.refund_accounts (
  buyer_id       TEXT PRIMARY KEY,
  bank_bin       TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name   TEXT NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- state: QUEUED (chờ hệ thống hoàn), SENDING (đã gửi lệnh ít nhất một lần, chưa rõ kết quả: không được hoàn tay để
-- khỏi hoàn hai lần), NEEDS_ACCOUNT (chờ người mua thêm tài khoản), MANUAL (quản trị viên hoàn tay), DONE (đã hoàn).
-- Khoản có sẵn trước bản này do quản trị viên hoàn tay như cũ.
ALTER TABLE payment.refunds
  -- Mã lệnh gửi cổng thanh toán: gửi lại cùng mã thì cổng không chi lần hai.
  ADD COLUMN id              UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN state           TEXT NOT NULL DEFAULT 'MANUAL'
    CHECK (state IN ('QUEUED', 'SENDING', 'NEEDS_ACCOUNT', 'MANUAL', 'DONE')),
  ADD COLUMN bank_bin        TEXT,
  ADD COLUMN account_number  TEXT,
  ADD COLUMN account_name    TEXT,
  ADD COLUMN attempts        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at TIMESTAMPTZ,
  ADD COLUMN last_error      TEXT,
  ADD COLUMN provider_ref    TEXT;
UPDATE payment.refunds SET state = 'DONE' WHERE resolved_at IS NOT NULL;
CREATE UNIQUE INDEX refunds_id_idx ON payment.refunds (id);
CREATE INDEX refunds_due_idx ON payment.refunds (next_attempt_at) WHERE state IN ('QUEUED', 'SENDING');
