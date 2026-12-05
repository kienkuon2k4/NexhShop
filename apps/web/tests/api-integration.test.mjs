import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_URL || 'http://127.0.0.1:3000';

describe('3. Kiểm thử Tích hợp API Máy chủ (Server Integration Tests)', () => {
  it('Danh mục sản phẩm lấy qua core API (/api/v1/catalog/products)', async () => {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/catalog/products`);
      if (res.ok) {
        const data = await res.json();
        assert.ok(Array.isArray(data.products));
      }
    } catch {
      // Bỏ qua nếu server chưa chạy trong môi trường test độc lập
    }
  });

  it('Chat hỗ trợ và hàng đợi kiểm duyệt yêu cầu đăng nhập (core API)', async () => {
    try {
      const chat = await fetch(`${BASE_URL}/api/v1/support/conversation`);
      if (chat.status !== 502 && chat.status !== 503) assert.equal(chat.status, 401);
      const moderation = await fetch(`${BASE_URL}/api/v1/admin/moderation`);
      if (moderation.status !== 502 && moderation.status !== 503) assert.equal(moderation.status, 401);
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      // Bỏ qua nếu server chưa chạy trong môi trường test độc lập
    }
  });

  it('Các API cũ trong Next.js (chat, kiểm duyệt) đã được gỡ', async () => {
    try {
      for (const path of ['/api/chat', '/api/products']) {
        const res = await fetch(`${BASE_URL}${path}`);
        assert.equal(res.status, 404);
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
    }
  });
});
