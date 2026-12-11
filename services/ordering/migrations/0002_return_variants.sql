-- Trả hàng theo từng phân loại: hai phân loại của cùng một sản phẩm trong đơn có thể khác giá.
ALTER TABLE ordering.return_items ADD COLUMN variant TEXT;
ALTER TABLE ordering.return_items DROP CONSTRAINT return_items_pkey;
CREATE UNIQUE INDEX return_items_line_idx ON ordering.return_items (return_id, product_id, coalesce(variant, ''));
