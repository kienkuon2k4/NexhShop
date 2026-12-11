import { test } from 'node:test';
import assert from 'node:assert/strict';

const { filterReviews } = await import('./reviews.ts');

test('lọc đánh giá theo sao, có ảnh, điểm thấp, chưa trả lời', () => {
  const reviews = [
    { id: 'a', rating: 5, images: ['x'], reply: null },
    { id: 'b', rating: 2, images: [], reply: { content: 'Xin lỗi' } },
    { id: 'c', rating: 3, reply: null },
  ];
  const ids = filter => filterReviews(reviews, filter).map(review => review.id).join('');
  assert.deepEqual(['all', 'images', 'unreplied', 'low', '5', '2', '1'].map(ids), ['abc', 'a', 'ac', 'bc', 'a', 'b', '']);
});
