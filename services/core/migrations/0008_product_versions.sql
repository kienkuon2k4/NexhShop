-- Lịch sử nội dung sản phẩm đã đăng và kết quả kiểm duyệt AI chạy nền cho từng phiên bản.
-- Mỗi lần đăng/sửa nội dung (người bán, quản trị viên, nội dung được duyệt) là một phiên bản mới.
CREATE TABLE catalog.product_versions (
  product_id   TEXT NOT NULL REFERENCES catalog.products (id),
  version      INT NOT NULL,
  submitted_by TEXT NOT NULL,
  -- Nội dung như người gửi nhập (productInput), để khôi phục khi phiên bản sau bị gỡ.
  payload      JSONB NOT NULL,
  -- CHECKING: chờ AI; PASSED: AI không gắn cờ; FLAGGED: AI gắn cờ (đã gỡ, chờ quản trị viên);
  -- SKIPPED: không cần kiểm (quản trị viên đăng/duyệt, hoặc không bật AI); SUPERSEDED: có phiên bản mới trước khi kiểm;
  -- ERROR: AI từ chối kiểm (vd. sai khóa) — nội dung đã qua bộ lọc từ khóa nên vẫn giữ.
  review       TEXT NOT NULL CHECK (review IN ('CHECKING', 'PASSED', 'FLAGGED', 'SKIPPED', 'SUPERSEDED', 'ERROR')),
  categories   TEXT[] NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ,
  PRIMARY KEY (product_id, version)
);

ALTER TABLE catalog.products
  ADD COLUMN version INT NOT NULL DEFAULT 0,
  -- Sản phẩm mới bị AI gắn cờ (chưa có phiên bản sạch nào): ẩn khỏi cửa hàng cho đến khi quản trị viên duyệt.
  ADD COLUMN hidden_at TIMESTAMPTZ;

-- Nội dung hiện có là phiên bản 1 (đã đăng trước khi có kiểm duyệt AI chạy nền).
INSERT INTO catalog.product_versions (product_id, version, submitted_by, payload, review, created_at)
SELECT id, 1, seller_id, data || jsonb_build_object('title', title, 'price', price), 'SKIPPED', updated_at
FROM catalog.products;
UPDATE catalog.products SET version = 1;
