// Chạy: node --test src/utils/order-ops.test.mjs  (Node ≥ 22.18 tự bỏ kiểu TypeScript)
// Logic ghi (đổi trả, hoàn kho, ngưỡng tồn kho) nằm ở core API và có test riêng trong services/core.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ops = await import('./order-ops.ts');

const product = (id, extra = {}) => ({
  id, title: `SP ${id}`, slug: id, brand: 'B', category: 'giadung', categoryName: 'Gia dụng',
  price: 100000, rating: 0, reviewsCount: 0, icon: 'x', inStock: true, deliveryTime: '2h', bulletPoints: [],
  ...extra,
});

const event = (type, extra = {}) => ({
  id: `${type}-${Math.random()}`, orderId: 'ord-1', type, label: type, actor: 'SELLER', status: null, note: null,
  at: '2026-11-29T14:11:00.000Z', ...extra,
});
const ret = status => ({ id: `rt-${status}`, status });

test('chỉ đơn đã giao và chưa có yêu cầu đang hiệu lực mới được trả hàng', () => {
  assert.equal(ops.canRequestReturn({ status: 'SHIPPED' }), false);
  assert.equal(ops.canRequestReturn({ status: 'DELIVERED' }), true);
  assert.equal(ops.canRequestReturn({ status: 'DELIVERED', returns: [ret('REQUESTED')] }), false);
  assert.equal(ops.canRequestReturn({ status: 'DELIVERED', returns: [ret('APPROVED')] }), false);
  assert.equal(ops.canRequestReturn({ status: 'DELIVERED', returns: [ret('REJECTED')] }), true);
  assert.equal(ops.latestReturnFor({ returns: [ret('REJECTED'), ret('REQUESTED')] }).status, 'REQUESTED');
});

test('cảnh báo tồn kho thấp theo ngưỡng của từng sản phẩm', () => {
  const list = [
    product('a', { stockQuantity: 0, inStock: false }),
    product('b', { stockQuantity: 4 }),
    product('c', { stockQuantity: 6, lowStockThreshold: 10 }),
    product('d'), // không có số tồn → bỏ qua
  ];
  const low = ops.lowStockItems(list);
  assert.deepEqual(low.map(i => [i.product.id, i.level, i.suggestedQuantity]), [['a', 'OUT', 15], ['b', 'LOW', 11], ['c', 'LOW', 24]]);
  // Một phân loại hết hàng vẫn được báo dù cả sản phẩm còn nhiều.
  const variants = { name: 'Size', options: [{ label: 'M', price: 1, stockQuantity: 0 }, { label: 'L', price: 1, stockQuantity: 40 }] };
  assert.deepEqual(ops.lowStockItems([product('e', { stockQuantity: 40, variants })]).map(i => [i.variant, i.level]), [['M', 'OUT']]);
});

test('dòng thời gian gồm mốc trạng thái và sự kiện đổi trả', () => {
  const events = [
    event('CREATED', { actor: 'BUYER', status: 'PENDING' }),
    event('STATUS_CHANGED', { status: 'PACKING', at: '2026-11-29T15:00:00.000Z' }),
  ];
  let steps = ops.buildTimeline({ status: 'PACKING', createdAt: 'x', events });
  assert.deepEqual(steps.map(s => s.done), [true, true, false, false]);
  assert.equal(steps[1].at, '2026-11-29T15:00:00.000Z');

  steps = ops.buildTimeline({
    status: 'DELIVERED', createdAt: 'x',
    events: [...events, event('RETURN_REQUESTED', { actor: 'BUYER' }), event('RETURN_REJECTED')],
  });
  assert.equal(steps.length, 6);
  assert.deepEqual(steps.slice(4).map(s => s.tone), ['warning', 'danger']);
  // Đơn không có nhật ký: mốc đầu dùng thời điểm đặt
  assert.equal(ops.buildTimeline({ status: 'DELIVERED', createdAt: '12/11/2026 09:30' })[0].at, '12/11/2026 09:30');
});

test('hành trình giao hàng nằm giữa mốc bàn giao và giao thành công', () => {
  const shipped = [
    event('CREATED', { status: 'PENDING' }), event('STATUS_CHANGED', { status: 'PACKING' }),
    event('STATUS_CHANGED', { status: 'SHIPPED', note: 'GHN · ABC123' }),
    event('SHIPMENT_UPDATED', { label: 'Đang vận chuyển', note: 'Kho Hà Nội' }),
    event('SHIPMENT_UPDATED', { label: 'Giao không thành công', note: 'Không gọi được' }),
  ];
  const steps = ops.buildTimeline({ status: 'SHIPPED', createdAt: 'x', events: shipped });
  assert.deepEqual(steps.map(s => [s.label, s.done]), [
    ['Đặt hàng thành công', true], ['Shop đang đóng gói', true], ['Đã bàn giao đơn vị vận chuyển', true],
    ['Đang vận chuyển', true], ['Giao không thành công', true], ['Giao hàng thành công', false],
  ]);
  assert.equal(steps[2].note, 'GHN · ABC123');
  assert.equal(steps[4].tone, 'danger');
  // Hàng về shop, đơn bị hủy: bước hủy ở cuối.
  const cancelled = ops.buildTimeline({ status: 'CANCELLED', createdAt: 'x', events: [...shipped, event('STATUS_CHANGED', { status: 'CANCELLED' })] });
  assert.equal(cancelled.at(-1).tone, 'danger');
  assert.equal(cancelled.filter(s => s.label === 'Đang vận chuyển').length, 1);
});

test('đơn bị hủy giữ các mốc đã qua và thêm bước hủy', () => {
  const steps = ops.buildTimeline({
    status: 'CANCELLED', createdAt: 'x',
    events: [event('CREATED', { status: 'PENDING' }), event('STATUS_CHANGED', { status: 'CANCELLED', actor: 'BUYER' })],
  });
  assert.deepEqual(steps.map(s => s.done), [true, false, false, false, true]);
  assert.equal(steps.at(-1).tone, 'danger');
});

test('giữ nguyên ngày dd/mm của dữ liệu cũ, chỉ định dạng lại chuỗi ISO', () => {
  assert.equal(ops.formatEventTime('12/11/2026 09:30'), '12/11/2026 09:30');
  assert.equal(ops.formatEventTime('Vừa xong'), 'Vừa xong');
  assert.match(ops.formatEventTime('2026-11-29T14:11:00.000Z'), /29\/11\/2026/);
});

test('tiền hoàn của đơn: đơn hủy đã thanh toán, hoặc trả hàng đã duyệt; yêu cầu chưa duyệt thì chưa có', () => {
  const item = (status, refundedAt = null) => ({ status, refundAmount: 50_000, refundedAt });
  assert.equal(ops.refundOf({}), undefined);
  assert.equal(ops.refundOf({ returns: [item('REQUESTED'), item('REJECTED')] }), undefined);
  assert.deepEqual(ops.refundOf({ returns: [item('REJECTED'), item('APPROVED', '2026-12-11')] }), { amount: 50_000, refundedAt: '2026-12-11' });
  assert.deepEqual(ops.refundOf({ refund: { amount: 9, refundedAt: null } }), { amount: 9, refundedAt: null });
});
