'use client';

import { useCallback, useEffect, useState } from 'react';
import { priceCheckout, voucherIneligibility, type PricingLine, type VoucherDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';

/**
 * Mã giảm giá của lần mua hàng và số tiền phải trả, tính bằng cùng công thức với server (server kiểm tra lại lúc đặt).
 * Đổi giỏ hàng có thể làm mã đã chọn hết hợp lệ: khi đó `problem` có lý do và mã không được tính.
 */
export function useVoucher(lines: PricingLine[]) {
  const [vouchers, setVouchers] = useState<VoucherDto[]>([]);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  const load = useCallback(() => coreApi<{ vouchers: VoucherDto[] }>('/vouchers').then(
    list => {
      setVouchers(list.vouchers.filter(voucher => voucher.status === 'ACTIVE'));
      setFailed(false);
    },
    () => setFailed(true),
  ), []);
  useEffect(() => { void load(); }, [load]);

  const applied = vouchers.find(voucher => voucher.code === code) ?? null;
  const problem = applied ? voucherIneligibility(applied, lines) : null;

  /** Chọn mã; trả về lý do nếu không dùng được. */
  const apply = (input: string): string | null => {
    const wanted = input.trim().toUpperCase();
    if (!wanted) return 'Hãy nhập mã giảm giá.';
    const voucher = vouchers.find(item => item.code === wanted);
    if (!voucher) return `Mã "${wanted}" không hợp lệ hoặc đã hết hạn.`;
    const reason = voucherIneligibility(voucher, lines);
    if (!reason) setCode(wanted);
    return reason;
  };

  return {
    /** Các mã đang phát hành, kèm lý do nếu giỏ hàng này chưa dùng được. */
    options: vouchers.map(voucher => ({ voucher, reason: voucherIneligibility(voucher, lines) })),
    failed,
    reload: load,
    applied,
    problem,
    apply,
    remove: () => setCode(null),
    pricing: priceCheckout(lines, problem ? null : applied),
  };
}

export type VoucherState = ReturnType<typeof useVoucher>;
