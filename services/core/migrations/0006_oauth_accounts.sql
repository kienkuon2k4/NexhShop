-- Tài khoản đăng nhập bằng Google: liên kết định danh Google (sub) với tài khoản core.
-- Tài khoản tạo qua Google không có mật khẩu: password_hash là giá trị không khớp được với bất kỳ mật khẩu nào.
CREATE TABLE identity.oauth_accounts (
  provider   TEXT NOT NULL CHECK (provider IN ('google')),
  subject    TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
  email      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX oauth_accounts_user_idx ON identity.oauth_accounts (user_id);
