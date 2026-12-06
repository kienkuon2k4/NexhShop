-- Đơn hàng chuyển sang service ordering (database riêng). Core giữ tồn kho và tham gia saga đặt hàng qua sự kiện.
-- Bảng ordering.* cũ không còn được core dùng; dữ liệu chép sang service ordering bằng
-- services/ordering/src/scripts/import-from-core.ts. Không xóa tự động ở đây.

-- Phần hàng đã giữ cho mỗi đơn (một lần đặt hàng, một shop). Trạng thái chặn trả lại hoặc trừ kho hai lần.
CREATE TABLE catalog.reservations (
  checkout_id UUID NOT NULL,
  seller_id   TEXT NOT NULL,
  -- [{ "productId": "...", "quantity": 2 }], gộp theo sản phẩm
  items       JSONB NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('RESERVED', 'RELEASED', 'SHIPPED')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (checkout_id, seller_id)
);

-- Người mua đã nhận thành công sản phẩm (điều kiện viết đánh giá), cập nhật từ sự kiện order.delivered.
CREATE TABLE reviews.purchases (
  buyer_id   TEXT NOT NULL,
  product_id TEXT NOT NULL,
  PRIMARY KEY (buyer_id, product_id)
);

-- Dữ liệu sẵn có từ các đơn trong database core.
INSERT INTO catalog.reservations (checkout_id, seller_id, items, status, created_at, updated_at)
SELECT o.checkout_id, o.seller_id,
  (SELECT jsonb_agg(jsonb_build_object('productId', product_id, 'quantity', quantity) ORDER BY product_id)
   FROM (SELECT product_id, sum(quantity)::int AS quantity FROM ordering.order_items
         WHERE order_id = o.id GROUP BY product_id) lines),
  CASE WHEN o.status IN ('PENDING', 'PACKING') THEN 'RESERVED'
       WHEN o.status = 'CANCELLED' THEN 'RELEASED'
       ELSE 'SHIPPED' END,
  o.created_at, o.updated_at
FROM ordering.orders o;

INSERT INTO reviews.purchases (buyer_id, product_id)
SELECT DISTINCT o.buyer_id, i.product_id
FROM ordering.orders o JOIN ordering.order_items i ON i.order_id = o.id
WHERE o.status = 'DELIVERED';
