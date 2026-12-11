-- Vận đơn của đơn: đơn vị vận chuyển, mã vận đơn và chặng hiện tại (hành trình chi tiết nằm ở order_events).
-- Đơn bàn giao trước khi có bảng này thì cả ba cột đều null. shipping_next_at: lúc NextShip giả lập sang chặng kế.
ALTER TABLE ordering.orders
  ADD COLUMN carrier          TEXT,
  ADD COLUMN tracking_code    TEXT,
  ADD COLUMN shipping_stage   TEXT CHECK (shipping_stage IN ('HANDED_OVER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED')),
  ADD COLUMN shipping_next_at TIMESTAMPTZ,
  ADD CONSTRAINT orders_shipment_check CHECK ((carrier IS NULL) = (shipping_stage IS NULL));

CREATE INDEX orders_shipping_due_idx ON ordering.orders (shipping_next_at)
  WHERE status = 'SHIPPED' AND shipping_next_at IS NOT NULL;
