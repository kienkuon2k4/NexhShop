-- Mọi tin nhắn đều đến quản trị viên (không có trợ lý tự động), nên không cần đánh dấu hội thoại chờ người thật.
ALTER TABLE support.conversations DROP COLUMN agent_requested;
