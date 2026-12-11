-- Tiền phải hoàn cho người mua khi đơn đã trả trước bị hủy. Service payment giữ danh sách việc hoàn tiền;
-- ở đây chỉ lưu để người mua và shop xem trên đơn. refunded_at: quản trị viên đã hoàn xong.
ALTER TABLE ordering.orders
  ADD COLUMN refund_amount BIGINT CHECK (refund_amount > 0),
  ADD COLUMN refunded_at   TIMESTAMPTZ;
