-- Hoàn tiền cho cả yêu cầu trả hàng được duyệt: return_id có giá trị thì khoản này là của yêu cầu trả hàng đó,
-- NULL là của đơn bị hủy. Mỗi đơn bị hủy hoặc mỗi yêu cầu trả hàng một khoản.
ALTER TABLE payment.refunds ADD COLUMN return_id TEXT;
ALTER TABLE payment.refunds DROP CONSTRAINT refunds_pkey;
CREATE UNIQUE INDEX refunds_ref_idx ON payment.refunds ((coalesce(return_id, order_id)));
