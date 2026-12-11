import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allocate, effectiveUnitPrice, listedPrice, priceCheckout, productInputSchema, readVariants, returnRefund,
  variantProblem,
  voucherIneligibility, type VoucherDto,
} from './index.ts';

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

const variants = { name: 'Bản', options: [{ label: 'Thường', price: 1_890_000 }, { label: 'Kèm khay', price: 2_150_000 }] };

test('giá theo phân loại; flash sale giảm cùng tỉ lệ cho mọi phân loại', () => {
  const product = { price: 1_890_000, variants };
  assert.equal(effectiveUnitPrice(product, 'Thường'), 1_890_000);
  assert.equal(effectiveUnitPrice(product, 'Kèm khay'), 2_150_000);
  // Chưa chọn hoặc phân loại lạ: giá sản phẩm (kho từ chối khi đặt, xem variantProblem).
  assert.equal(effectiveUnitPrice(product), 1_890_000);
  assert.equal(effectiveUnitPrice(product, 'Bản lạ'), 1_890_000);
  const flash = { ...product, isFlashSale: true, flashSalePrice: 1_512_000 };
  assert.equal(effectiveUnitPrice(flash, 'Thường'), 1_512_000);
  assert.equal(effectiveUnitPrice(flash, 'Kèm khay'), 1_720_000);
  assert.equal(listedPrice({ price: 5, variants: { name: 'x', options: [{ label: 'a', price: 9 }, { label: 'b', price: 7 }] } }), 7);
  assert.equal(listedPrice({ price: 5 }), 5);
});

test('sản phẩm có phân loại thì bắt buộc chọn; phân loại không có thì từ chối', () => {
  assert.equal(variantProblem({ variants }, 'Thường'), null);
  assert.equal(variantProblem({ variants }), 'VARIANT_REQUIRED');
  assert.equal(variantProblem({ variants }, ''), 'VARIANT_REQUIRED');
  assert.equal(variantProblem({ variants }, 'Bản lạ'), 'VARIANT_UNAVAILABLE');
  assert.equal(variantProblem({}, 'Thường'), 'VARIANT_UNAVAILABLE');
  assert.equal(variantProblem({}), null);
});

test('phân loại của sản phẩm: cần tên nhóm, tên không trùng, giá hợp lệ', () => {
  const input = { title: 'Áo thun', slug: 'ao-thun', category: 'thoitrang', price: 100_000 };
  const valid = (value: unknown) => productInputSchema.safeParse({ ...input, variants: value }).success;
  assert.ok(valid(undefined));
  assert.ok(valid(variants));
  assert.ok(!valid({ ...variants, name: ' ' }));
  assert.ok(!valid({ ...variants, options: [] }));
  assert.ok(!valid({ ...variants, options: [{ label: 'M', price: 1 }, { label: ' m ', price: 2 }] }));
  assert.ok(!valid({ ...variants, options: [{ label: 'M', price: 0 }] }));
  assert.ok(!valid({ ...variants, options: [{ label: 'M' }] }));
  // Dữ liệu đã lưu không đúng dạng được coi là không có phân loại.
  assert.deepEqual(readVariants(variants), variants);
  assert.equal(readVariants({ name: 'Size' }), null);
  assert.equal(readVariants(undefined), null);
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

test('tiền hoàn trả hàng: mã giảm chia theo tỉ lệ tiền từng món, trả hết thì đúng tiền đã trả', () => {
  assert.equal(returnRefund({ subtotal: 300_000, discount: 0 }, 100_000), 100_000);
  assert.equal(returnRefund({ subtotal: 300_000, discount: 30_000 }, 100_000), 90_000);
  assert.equal(returnRefund({ subtotal: 1_890_000, discount: 75_965 }, 1_890_000), 1_814_035);
  assert.equal(returnRefund({ subtotal: 300_000, discount: 10_000 }, 100_000), 96_667);
  assert.equal(returnRefund({ subtotal: 100_000, discount: 100_000 }, 100_000), 0);
  assert.equal(returnRefund({ subtotal: 0, discount: 0 }, 0), 0);
});
