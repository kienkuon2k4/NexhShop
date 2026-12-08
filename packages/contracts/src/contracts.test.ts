import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ORDER_STATUS_CHANGED, checkoutRequestedPayloadSchema, eventEnvelopeSchema, orderStatusChangedPayloadSchema,
} from './index.ts';

const statusChanged = eventEnvelopeSchema(ORDER_STATUS_CHANGED, orderStatusChangedPayloadSchema);
const event = {
  id: crypto.randomUUID(),
  type: ORDER_STATUS_CHANGED,
  version: 1,
  occurredAt: '2026-12-05T10:00:00+07:00',
  producer: 'ordering',
  payload: {
    orderId: 'o1', orderNumber: 'NX-2026-000001', buyerId: 'u1', sellerId: 's1', shopName: 'Shop A',
    type: 'STATUS_CHANGED', label: 'Đang giao', status: 'SHIPPED', actor: 'SELLER', total: 250_000, note: null,
  },
};

test('envelope sự kiện kiểm tra id, loại, thời điểm và payload', () => {
  assert.equal(statusChanged.safeParse(event).success, true);
  assert.equal(statusChanged.safeParse({ ...event, type: 'order.created' }).success, false);
  assert.equal(statusChanged.safeParse({ ...event, id: 'khong-phai-uuid' }).success, false);
  assert.equal(statusChanged.safeParse({ ...event, occurredAt: 'hôm qua' }).success, false);
  assert.equal(statusChanged.safeParse({ ...event, payload: { ...event.payload, total: -1 } }).success, false);
});

test('lệnh đặt hàng bị từ chối khi rỗng hoặc số lượng không hợp lệ', () => {
  const base = { checkoutId: crypto.randomUUID(), buyerId: 'u1', requestedAt: '2026-12-05T10:00:00+07:00' };
  assert.equal(checkoutRequestedPayloadSchema.safeParse({ ...base, items: [{ productId: 'p1', quantity: 2 }] }).success, true);
  assert.equal(checkoutRequestedPayloadSchema.safeParse({ ...base, items: [] }).success, false);
  assert.equal(checkoutRequestedPayloadSchema.safeParse({ ...base, items: [{ productId: 'p1', quantity: 0 }] }).success, false);
  assert.equal(checkoutRequestedPayloadSchema.safeParse({ ...base, items: [{ productId: 'p1', quantity: 1.5 }] }).success, false);
  assert.equal(checkoutRequestedPayloadSchema.safeParse({ ...base, items: [{ productId: '', quantity: 1 }] }).success, false);
});
