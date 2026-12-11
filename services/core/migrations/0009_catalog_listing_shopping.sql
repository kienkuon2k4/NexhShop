-- Số đã bán thật (hàng đã bàn giao vận chuyển), thay cho chuỗi "đã bán" người bán tự nhập.
ALTER TABLE catalog.products ADD COLUMN sold_count INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0);
UPDATE catalog.products p SET sold_count = shipped.quantity
FROM (
  SELECT item->>'productId' AS product_id, sum((item->>'quantity')::int)::int AS quantity
  FROM catalog.reservations r CROSS JOIN LATERAL jsonb_array_elements(r.items) AS item
  WHERE r.status = 'SHIPPED' GROUP BY 1
) shipped
WHERE shipped.product_id = p.id;

-- Điểm đánh giá, số đã bán và nhãn chính hãng do server tính, không đọc từ dữ liệu người bán gửi nữa.
UPDATE catalog.products SET data = data - '{rating,reviewsCount,reviews,soldCountMonth,soldCount,shopeeMall}'::text[];

-- Trang sản phẩm tìm theo slug; trang chủ lọc theo ngành hàng.
CREATE INDEX products_slug_idx ON catalog.products ((data->>'slug')) WHERE deleted_at IS NULL;
CREATE INDEX products_category_idx ON catalog.products ((data->>'category'), created_at DESC) WHERE deleted_at IS NULL;

-- Giỏ hàng và sản phẩm yêu thích của tài khoản (đồng bộ giữa các thiết bị).
CREATE SCHEMA shopping;

CREATE TABLE shopping.carts (
  user_id    TEXT PRIMARY KEY,
  -- [{ "productId": "...", "variant": "Size 41", "quantity": 2 }] theo thứ tự thêm vào giỏ; không lưu giá.
  lines      JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE shopping.wishlist_items (
  user_id    TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
