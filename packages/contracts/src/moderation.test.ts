import assert from 'node:assert/strict';
import { test } from 'node:test';
import { productModerationContent } from './index.ts';

test('nội dung sản phẩm cần kiểm duyệt gồm chữ hiển thị và ảnh không trùng', () => {
  const content = productModerationContent({
    title: 'Nồi chiên', brand: 'Philips', fullDescription: 'Mô tả', bulletPoints: ['Bền', 3],
    specifications: [{ label: 'Dung tích', value: '6.5L' }],
    variants: { name: 'Bản', options: [{ label: 'Tiêu chuẩn' }] },
    image: 'https://a/1.jpg', gallery: ['https://a/1.jpg', 'https://a/2.jpg'],
  });
  assert.equal(content.text, 'Nồi chiên\nPhilips\nMô tả\nBền\nDung tích\n6.5L\nBản\nTiêu chuẩn');
  assert.deepEqual(content.images, ['https://a/1.jpg', 'https://a/2.jpg']);
  assert.deepEqual(productModerationContent({ title: 'X' }), { text: 'X', images: [] });
});
