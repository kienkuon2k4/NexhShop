import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySales, dayOf, shopRating, shopStats } from './seller-stats.ts';

const NOW = Date.parse('2026-12-11T03:00:00Z'); // 10:00 ngày 11/12 giờ Việt Nam
const order = (placedAt, totalPrice, status = 'DELIVERED') => ({ placedAt, totalPrice, status });

test('ngày tính theo giờ Việt Nam', () => {
  assert.equal(dayOf(Date.parse('2026-12-10T16:59:59Z')), '2026-12-10');
  assert.equal(dayOf(Date.parse('2026-12-10T17:00:00Z')), '2026-12-11');
});

test('doanh số tháng không tính đơn hủy, đơn chưa thanh toán và đơn tháng trước', () => {
  const stats = shopStats([
    order('2026-12-01T00:00:00Z', 100),
    order('2026-11-30T17:30:00Z', 10), // 00:30 ngày 01/12 giờ Việt Nam
    order('2026-11-30T16:30:00Z', 1_000),
    order('2026-12-05T00:00:00Z', 500, 'CANCELLED'),
    order('2026-12-05T00:00:00Z', 500, 'AWAITING_PAYMENT'),
    order('2026-12-06T00:00:00Z', 7, 'PENDING'),
    order('2026-12-06T00:00:00Z', 3, 'PACKING'),
  ], NOW);
  assert.deepEqual(stats, { monthRevenue: 120, monthOrders: 4, toConfirm: 1, packing: 1, cancelled: 1, total: 7 });
});

test('doanh số từng ngày: đủ số ngày, ngày không có đơn là 0', () => {
  const days = dailySales([
    order('2026-12-11T01:00:00Z', 50),
    order('2026-12-11T02:00:00Z', 70, 'PENDING'),
    order('2026-12-09T05:00:00Z', 30),
    order('2026-12-09T05:00:00Z', 99, 'CANCELLED'),
    order('2026-12-01T05:00:00Z', 999), // ngoài khoảng
  ], 3, NOW);
  assert.deepEqual(days, [
    { day: '2026-12-09', revenue: 30, orders: 1 },
    { day: '2026-12-10', revenue: 0, orders: 0 },
    { day: '2026-12-11', revenue: 120, orders: 2 },
  ]);
});

test('điểm gian hàng là trung bình theo số đánh giá', () => {
  assert.deepEqual(shopRating([{ rating: 5, reviewsCount: 1 }, { rating: 4, reviewsCount: 3 }, { rating: 0, reviewsCount: 0 }]),
    { count: 4, average: 4.3 });
  assert.deepEqual(shopRating([]), { count: 0, average: 0 });
});
