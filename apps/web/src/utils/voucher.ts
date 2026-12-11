import type { VoucherDto } from '@nextshop/contracts';
import { formatVND } from './format.ts';

type Benefit = Pick<VoucherDto, 'discountType' | 'discountValue' | 'maxDiscountAmount' | 'freeshipMaxAmount'>;

/** Mã giảm được gì, vd. "Giảm 10%, tối đa 50.000 ₫". */
export function voucherBenefit(voucher: Benefit) {
  if (voucher.discountType === 'FREESHIP') {
    const cap = voucher.freeshipMaxAmount || voucher.discountValue;
    return `Giảm phí vận chuyển${cap ? `, tối đa ${formatVND(cap)}` : ''}`;
  }
  if (voucher.discountType === 'FIXED') return `Giảm ${formatVND(voucher.discountValue)}`;
  return `Giảm ${voucher.discountValue}%${voucher.maxDiscountAmount ? `, tối đa ${formatVND(voucher.maxDiscountAmount)}` : ''}`;
}

/** Thời điểm cuối ngày `day` (yyyy-mm-dd) theo giờ Việt Nam. */
export const endOfDay = (day: string) => `${day}T23:59:59+07:00`;
