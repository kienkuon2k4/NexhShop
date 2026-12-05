import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocate, effectiveUnitPrice, priceCheckout, voucherIneligibility, type VoucherDto } from './index.ts';

const voucher = (extra: Partial<VoucherDto>): VoucherDto => ({
  code: 'MA', title: 'Mã', sellerId: null, shopName: null, discountType: 'FIXED', discountValue: 50_000,
  minOrderValue: 0, maxDiscountAmount: null, freeshipMaxAmount: null, usageLimit: 10, usedCount: 0,
  startsAt: '2026-01-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z', status: 'ACTIVE', ...extra,
});
const NOW = new Date('2026-12-05T00:00:00Z');

test('chia tiền theo tỉ lệ luôn đúng tổng', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(0, [5, 5]), [0, 0]);
  const parts = allocate(99_999, [123_456, 7, 890_001]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 99_999);
});

test('giá flash sale chỉ dùng khi đang chạy', () => {
  assert.equal(effectiveUnitPrice({ price: 100, isFlashSale: true, flashSalePrice: 80 }), 80);
  assert.equal(effectiveUnitPrice({ price: 100, isFlashSale: false, flashSalePrice: 80 }), 100);
});

test('mỗi shop một phí vận chuyển, voucher toàn sàn chia theo tiền hàng', () => {
  const lines = [
    { sellerId: 'a', unitPrice: 300_000, quantity: 1 },
    { sellerId: 'b', unitPrice: 100_000, quantity: 1 },
  ];
  const pricing = priceCheckout(lines, voucher({ discountValue: 40_000 }));
  assert.equal(pricing.shippingFee, 60_000);
  assert.deepEqual(pricing.shops.map(s => s.discount), [30_000, 10_000]);
  assert.equal(pricing.total, 400_000 - 40_000 + 60_000);
});

test('voucher của shop chỉ giảm cho shop đó', () => {
  const lines = [
    { sellerId: 'a', unitPrice: 300_000, quantity: 1 },
    { sellerId: 'b', unitPrice: 100_000, quantity: 1 },
  ];
  const shipOnly = voucher({ sellerId: 'b', discountType: 'FREESHIP', freeshipMaxAmount: 20_000 });
  assert.equal(voucherIneligibility(shipOnly, lines, NOW), null);
  const pricing = priceCheckout(lines, shipOnly);
  assert.deepEqual(pricing.shops.map(s => s.shippingDiscount), [0, 20_000]);
  assert.match(voucherIneligibility(voucher({ sellerId: 'c', shopName: 'C' }), lines, NOW)!, /chỉ áp dụng/);
});

test('voucher phần trăm có trần, không giảm quá tiền hàng', () => {
  const lines = [{ sellerId: 'a', unitPrice: 2_000_000, quantity: 1 }];
  assert.equal(priceCheckout(lines, voucher({ discountType: 'PERCENT', discountValue: 10, maxDiscountAmount: 100_000 })).discount, 100_000);
  assert.equal(priceCheckout([{ sellerId: 'a', unitPrice: 20_000, quantity: 1 }], voucher({ discountValue: 50_000 })).discount, 20_000);
});

test('từ chối voucher hết hạn, hết lượt hoặc chưa đủ giá trị tối thiểu', () => {
  const lines = [{ sellerId: 'a', unitPrice: 100_000, quantity: 1 }];
  assert.match(voucherIneligibility(voucher({ endsAt: '2026-06-01T00:00:00Z' }), lines, NOW)!, /hết hạn/);
  assert.match(voucherIneligibility(voucher({ usedCount: 10 }), lines, NOW)!, /hết lượt/);
  assert.match(voucherIneligibility(voucher({ minOrderValue: 500_000 }), lines, NOW)!, /tối thiểu/);
});
