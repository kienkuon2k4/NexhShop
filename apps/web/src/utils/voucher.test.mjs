import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endOfDay, voucherBenefit } from './voucher.ts';

const voucher = extra => ({ discountType: 'FIXED', discountValue: 20_000, maxDiscountAmount: null, freeshipMaxAmount: null, ...extra });

test('mô tả mức giảm của từng loại mã', () => {
  assert.equal(voucherBenefit(voucher()), 'Giảm 20.000 ₫');
  assert.equal(voucherBenefit(voucher({ discountType: 'PERCENT', discountValue: 10 })), 'Giảm 10%');
  assert.equal(voucherBenefit(voucher({ discountType: 'PERCENT', discountValue: 10, maxDiscountAmount: 50_000 })), 'Giảm 10%, tối đa 50.000 ₫');
  assert.equal(voucherBenefit(voucher({ discountType: 'FREESHIP', discountValue: 0, freeshipMaxAmount: 15_000 })), 'Giảm phí vận chuyển, tối đa 15.000 ₫');
  assert.equal(voucherBenefit(voucher({ discountType: 'FREESHIP', discountValue: 0 })), 'Giảm phí vận chuyển');
});

test('hạn của mã là hết ngày theo giờ Việt Nam', () => {
  assert.equal(new Date(endOfDay('2026-12-31')).toISOString(), '2026-12-31T16:59:59.000Z');
});
