import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderStatusChangedEventSchema, placeOrderCommandSchema } from './index.ts';

test('lệnh đặt hàng hợp lệ được chấp nhận', () => {
  const command = { id: 'req-1', buyerId: 'u1', shopId: 's1', items: [{ sku: 'SKU-1', quantity: 2 }] };
  assert.deepEqual(placeOrderCommandSchema.parse(command), command);
});

test('lệnh đặt hàng bị từ chối khi rỗng hoặc số lượng không hợp lệ', () => {
  const base = { id: 'req-1', buyerId: 'u1', shopId: 's1' };
  assert.equal(placeOrderCommandSchema.safeParse({ ...base, items: [] }).success, false);
  assert.equal(placeOrderCommandSchema.safeParse({ ...base, items: [{ sku: 'A', quantity: 0 }] }).success, false);
  assert.equal(placeOrderCommandSchema.safeParse({ ...base, items: [{ sku: 'A', quantity: 1.5 }] }).success, false);
  assert.equal(placeOrderCommandSchema.safeParse({ ...base, items: [{ sku: '', quantity: 1 }] }).success, false);
});

test('event đổi trạng thái đơn kiểm tra envelope và payload', () => {
  const event = {
    id: crypto.randomUUID(),
    type: 'order.status-changed',
    version: 1,
    occurredAt: '2026-12-05T10:00:00+07:00',
    producer: 'order-service',
    payload: { orderId: 'o1', shopId: 's1', status: 'SHIPPED', actorId: 'seller-1' },
  };
  assert.equal(orderStatusChangedEventSchema.safeParse(event).success, true);
  assert.equal(orderStatusChangedEventSchema.safeParse({ ...event, type: 'order.created' }).success, false);
  assert.equal(orderStatusChangedEventSchema.safeParse({
    ...event, payload: { ...event.payload, status: 'LOST' },
  }).success, false);
});
