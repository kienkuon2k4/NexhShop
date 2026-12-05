import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  commissionFee,
  commissionRateRequestSchema,
  flashSalePrice,
  shopVoucherInputSchema,
} from './index.ts';

test('giá flash sale và phí sàn làm tròn đến đồng', () => {
  assert.equal(flashSalePrice(100_000, 20), 80_000);
  assert.equal(flashSalePrice(99_999, 33), 66_999);
  assert.equal(commissionFee(300_000, 10.5), 31_500);
  assert.equal(commissionFee(0, 8), 0);
});

test('phí sàn tối đa 1 chữ số thập phân, trong khoảng 0-50%', () => {
  assert.ok(commissionRateRequestSchema.safeParse({ rate: 8.5 }).success);
  assert.ok(commissionRateRequestSchema.safeParse({ rate: 0 }).success);
  assert.ok(!commissionRateRequestSchema.safeParse({ rate: 7.25 }).success);
  assert.ok(!commissionRateRequestSchema.safeParse({ rate: 51 }).success);
});

test('voucher shop: chuẩn hóa mã, chặn % quá lớn và ngày kết thúc trước ngày bắt đầu', () => {
  const base = { code: ' shop50k ', title: 'Giảm 50k', discountType: 'FIXED', discountValue: 50_000 };
  const parsed = shopVoucherInputSchema.parse(base);
  assert.equal(parsed.code, 'SHOP50K');
  assert.equal(parsed.usageLimit, 100);
  assert.ok(!shopVoucherInputSchema.safeParse({ ...base, code: 'MÃ GIẢM' }).success);
  assert.ok(!shopVoucherInputSchema.safeParse({ ...base, discountType: 'PERCENT', discountValue: 91 }).success);
  assert.ok(!shopVoucherInputSchema.safeParse({
    ...base, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-01T00:00:00Z',
  }).success);
});
