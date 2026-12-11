import { test } from 'node:test';
import assert from 'node:assert/strict';

const { mergeLatest, mergeOlder, unreadLabel, unreadOf } = await import('./shop-chat.ts');

const page = (from, to, hasMore = false) => ({ messages: Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i })), hasMore });
const ids = ({ messages, hasMore }) => [messages[0]?.id, messages.at(-1)?.id, messages.length, hasMore];

test('gộp tin mới: bỏ trùng, giữ tin cũ đã tải và nút xem tin cũ hơn', () => {
  assert.deepEqual(ids(mergeLatest(page(1, 0), page(5, 8, true))), [5, 8, 4, true]);
  assert.deepEqual(ids(mergeLatest(page(1, 8, false), page(5, 10, true))), [1, 10, 10, false]);
  // Hai trang liền nhau nhưng không chồng lên nhau: không chắc có hở hay không, lấy trang mới.
  assert.deepEqual(ids(mergeLatest(page(1, 8), page(40, 89, true))), [40, 89, 50, true]);
  // Cả cuộc trò chuyện nằm trong một trang thì không thể hở.
  assert.deepEqual(ids(mergeLatest(page(1, 3), page(5, 8))), [1, 8, 7, false]);
});

test('gộp tin cũ hơn', () => {
  assert.deepEqual(ids(mergeOlder(page(51, 60, true), page(1, 50))), [1, 60, 60, false]);
});

test('đếm chưa đọc theo vai', () => {
  const chats = [{ side: 'BUYER', unread: 2 }, { side: 'SELLER', unread: 5 }, { side: 'BUYER', unread: 1 }];
  assert.deepEqual([unreadOf(chats, 'BUYER'), unreadOf(chats, 'SELLER'), unreadOf([], 'BUYER')], [3, 5, 0]);
  assert.deepEqual([unreadLabel(99), unreadLabel(100)], ['99', '99+']);
});
