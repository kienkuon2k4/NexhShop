-- Ảnh người mua đính kèm đánh giá (URL của service media) và câu trả lời của shop (mỗi đánh giá một câu).
ALTER TABLE reviews.reviews
  ADD COLUMN images     TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN reply      TEXT,
  ADD COLUMN replied_at TIMESTAMPTZ,
  ADD CONSTRAINT reviews_reply_check CHECK ((reply IS NULL) = (replied_at IS NULL));
