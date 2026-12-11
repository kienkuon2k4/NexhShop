-- Tồn kho riêng cho từng phân loại (size, màu...). Sản phẩm có phân loại thì số còn bán được của sản phẩm
-- (products.on_hand - products.reserved) luôn bằng tổng số còn bán được của các phân loại đang bán.
CREATE TABLE catalog.variant_stock (
  product_id TEXT NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  on_hand    INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved   INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  -- Người bán bỏ phân loại thì giữ lại dòng: đơn chưa giao còn cần, và thêm lại phân loại thì lấy lại số cũ.
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (product_id, label)
);

-- Số còn bán được hiện có chia đều cho các phân loại (phần lẻ vào các phân loại đầu); người bán chỉnh lại sau.
-- Hàng đã giữ cho đơn cũ không rõ phân loại nên vẫn chỉ ghi ở sản phẩm.
INSERT INTO catalog.variant_stock (product_id, label, on_hand)
SELECT p.id, o.value->>'label',
  (p.on_hand - p.reserved) / n.total + CASE WHEN o.position <= (p.on_hand - p.reserved) % n.total THEN 1 ELSE 0 END
FROM catalog.products p
CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(p.data->'variants'->'options') = 'array'
  THEN p.data->'variants'->'options' ELSE '[]'::jsonb END AS list) v
CROSS JOIN LATERAL (SELECT jsonb_array_length(v.list) AS total) n
CROSS JOIN LATERAL jsonb_array_elements(v.list) WITH ORDINALITY AS o(value, position)
WHERE o.value->>'label' IS NOT NULL;
