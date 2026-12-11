import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARRIERS, carrierSchema, shipmentInputSchema, shipmentProgressSchema, trackingUrl } from './shipping.ts';

test('vận đơn: mã chuẩn hóa, bắt buộc với đơn vị có mã, bỏ qua với đơn vị không cần', () => {
  assert.deepEqual(shipmentInputSchema.parse({ carrier: 'SPX', trackingCode: ' spxvn01234 ' }), { carrier: 'SPX', trackingCode: 'SPXVN01234' });
  for (const trackingCode of [undefined, '', 'AB', 'CÓ DẤU 123', 'A B C D E', '-ABCDE', 'X'.repeat(41)]) {
    assert.equal(shipmentInputSchema.safeParse({ carrier: 'GHN', trackingCode }).success, false, String(trackingCode));
  }
  for (const carrier of ['SELF', 'NEXTSHIP']) {
    assert.deepEqual(shipmentInputSchema.parse({ carrier, trackingCode: 'GI-DO' }), { carrier, trackingCode: null });
  }
});

test('link tra cứu: chỉ khi có mã và đơn vị có trang tra cứu, luôn là https', () => {
  assert.equal(trackingUrl('GHN', null), null);
  assert.equal(trackingUrl('SELF', 'ABCDE'), null);
  assert.equal(trackingUrl('NEXTSHIP', 'NS1'), null);
  for (const carrier of carrierSchema.options.filter(id => CARRIERS[id].trackUrl)) assert.match(trackingUrl(carrier, 'ABCDE')!, /^https:\/\//);
});

test('giao không thành công phải ghi lý do; các chặng khác thì không', () => {
  assert.equal(shipmentProgressSchema.safeParse({ stage: 'DELIVERY_FAILED' }).success, false);
  assert.equal(shipmentProgressSchema.safeParse({ stage: 'DELIVERY_FAILED', note: 'Không gọi được' }).success, true);
  assert.equal(shipmentProgressSchema.safeParse({ stage: 'IN_TRANSIT' }).success, true);
});
