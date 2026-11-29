// Chạy: node --test src/utils/order-ops.test.mjs  (Node ≥ 22.18 tự bỏ kiểu TypeScript)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Giả lập môi trường trình duyệt tối thiểu
const memory = new Map();
Object.assign(globalThis, {
  window: Object.assign(globalThis, { dispatchEvent: () => true }),
  localStorage: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => void memory.set(k, String(v)),
    removeItem: (k) => void memory.delete(k),
  },
});

const ops = await import('./order-ops.ts');

const product = (id, extra = {}) => ({
  id, title: `SP ${id}`, slug: id, brand: 'B', category: 'giadung', categoryName: 'Gia dụng',
  price: 100000, rating: 0, reviewsCount: 0, icon: 'x', inStock: true, deliveryTime: '2h', bulletPoints: [],
  ...extra,
});

const order = (status = 'DELIVERED') => ({
  id: 'ord-1', orderNumber: 'NX-1', status, createdAt: '12/11/2026 09:30',
  items: [{ product: product('p1'), quantity: 2 }, { product: product('p2'), quantity: 1 }],
  totalPrice: 300000, shippingFee: 0, finalPrice: 300000, paymentMethod: 'COD', deliveryEstimate: '',
  shippingAddress: { receiverName: 'An' },
});

beforeEach(() => memory.clear());

test('chỉ đơn đã giao mới được yêu cầu trả hàng', () => {
  assert.equal(ops.canRequestReturn(order('SHIPPED'), ops.readOrderOps()), false);
  assert.equal(ops.canRequestReturn(order(), ops.readOrderOps()), true);
  assert.throws(() => ops.requestReturn({ order: order('PENDING'), items: [{ productId: 'p1', quantity: 1 }], reason: 'Lỗi' }));
});

test('kiểm tra số lượng trả và tính tiền hoàn', () => {
  assert.throws(() => ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 3 }], reason: 'Lỗi' }), /không hợp lệ/);
  assert.throws(() => ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 0 }], reason: 'Lỗi' }), /ít nhất một/);
  assert.throws(() => ops.requestReturn({ order: order(), items: [{ productId: 'x', quantity: 1 }], reason: 'Lỗi' }), /không thuộc/);
  const r = ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 0 }], reason: 'Lỗi' });
  assert.equal(r.refundAmount, 200000);
  assert.deepEqual(r.items.map(i => i.productId), ['p1']);
  // Không cho gửi trùng khi đang chờ duyệt
  assert.equal(ops.canRequestReturn(order(), ops.readOrderOps()), false);
  assert.throws(() => ops.requestReturn({ order: order(), items: [{ productId: 'p2', quantity: 1 }], reason: 'Lỗi' }));
});

test('duyệt trả hàng hoàn kho đúng một lần', () => {
  const r = ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 2 }], reason: 'Lỗi' });
  const restocked = [];
  const restock = (id, q) => { restocked.push([id, q]); return true; };
  ops.resolveReturn(r.id, true, 'OK', restock);
  ops.resolveReturn(r.id, true, 'OK', restock); // bấm lặp
  assert.deepEqual(restocked, [['p1', 2]]);
  const state = ops.readOrderOps();
  assert.equal(state.returns[0].status, 'APPROVED');
  assert.deepEqual(state.events.map(e => e.type), ['RETURN_REQUESTED', 'RETURN_APPROVED', 'RESTOCKED']);
  assert.equal(ops.canRequestReturn(order(), state), false);
});

test('từ chối không hoàn kho và cho phép gửi lại', () => {
  const r = ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 1 }], reason: 'Lỗi' });
  let called = false;
  ops.resolveReturn(r.id, false, 'Hết hạn', () => (called = true));
  assert.equal(called, false);
  assert.equal(ops.readOrderOps().returns[0].status, 'REJECTED');
  assert.equal(ops.canRequestReturn(order(), ops.readOrderOps()), true);
});

test('cảnh báo tồn kho thấp theo ngưỡng', () => {
  const list = [
    product('a', { stockQuantity: 0, inStock: false }),
    product('b', { stockQuantity: 4 }),
    product('c', { stockQuantity: 6 }),
    product('d'), // không có số tồn → bỏ qua
  ];
  let low = ops.lowStockItems(list, ops.readOrderOps());
  assert.deepEqual(low.map(i => [i.product.id, i.level, i.suggestedQuantity]), [['a', 'OUT', 15], ['b', 'LOW', 11]]);
  ops.setLowStockThreshold('c', 10);
  low = ops.lowStockItems(list, ops.readOrderOps());
  assert.deepEqual(low.map(i => [i.product.id, i.suggestedQuantity]), [['a', 15], ['b', 11], ['c', 24]]);
  ops.setLowStockThreshold('c', -1); // giá trị sai bị bỏ qua
  assert.equal(ops.readOrderOps().lowStockThresholds.c, 10);
});

test('dòng thời gian gồm mốc trạng thái và sự kiện đổi trả', () => {
  ops.recordOrderEvent('ord-1', 'CREATED', 'Đặt hàng thành công', 'BUYER');
  ops.recordOrderEvent('ord-1', 'STATUS_CHANGED', 'Đóng gói', 'SELLER', 'PACKING');
  let steps = ops.buildTimeline(order('PACKING'), ops.readOrderOps());
  assert.deepEqual(steps.map(s => s.done), [true, true, false, false]);
  assert.ok(steps[1].at && !Number.isNaN(Date.parse(steps[1].at)));

  const r = ops.requestReturn({ order: order(), items: [{ productId: 'p1', quantity: 1 }], reason: 'Lỗi' });
  ops.resolveReturn(r.id, false, undefined, () => true);
  steps = ops.buildTimeline(order(), ops.readOrderOps());
  assert.equal(steps.length, 6);
  assert.deepEqual(steps.slice(4).map(s => s.tone), ['warning', 'danger']);
  // Đơn dữ liệu cũ không có nhật ký: mốc đầu dùng createdAt sẵn có
  assert.equal(ops.buildTimeline({ id: 'old', status: 'DELIVERED', createdAt: '12/11/2026 09:30' }, ops.readOrderOps())[0].at, '12/11/2026 09:30');
});

test('dữ liệu localStorage hỏng không làm sập trang', () => {
  memory.set(ops.orderOpsKey, '{not json');
  assert.deepEqual(ops.readOrderOps(), { returns: [], events: [], lowStockThresholds: {} });
});

test('giữ nguyên ngày dd/mm của dữ liệu cũ, chỉ định dạng lại chuỗi ISO', () => {
  assert.equal(ops.formatEventTime('12/11/2026 09:30'), '12/11/2026 09:30');
  assert.equal(ops.formatEventTime('Vừa xong'), 'Vừa xong');
  assert.match(ops.formatEventTime('2026-11-29T14:11:00.000Z'), /29\/11\/2026/);
});
