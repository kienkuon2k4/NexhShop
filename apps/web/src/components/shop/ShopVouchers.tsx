'use client';

import React from 'react';
import { Ticket } from 'lucide-react';
import type { VoucherDto } from '@nextshop/contracts';
import { notify } from '@/lib/notify';
import { formatVND } from '@/utils/format';
import { voucherBenefit } from '@/utils/voucher';

/** Mã giảm giá của gian hàng; chép mã để nhập ở giỏ hàng. */
export function ShopVouchers({ vouchers }: { vouchers: VoucherDto[] }) {
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      notify.success(`Đã chép mã ${code}. Nhập mã ở giỏ hàng để được giảm.`);
    } catch {
      notify.info(`Mã giảm giá: ${code}. Nhập mã ở giỏ hàng để được giảm.`);
    }
  };
  return (
    <section aria-label="Mã giảm giá của gian hàng" className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
      <h2 className="font-black text-sm flex items-center gap-1.5"><Ticket className="w-4 h-4 text-amber-600" /> Mã giảm giá của shop</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {vouchers.map(voucher => (
          <li key={voucher.code} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50">
            <span className="min-w-0">
              <strong className="block text-slate-900">{voucher.code}</strong>
              <span className="block text-slate-700">{voucherBenefit(voucher)}</span>
              {voucher.minOrderValue > 0 && <span className="block text-slate-500">Đơn từ {formatVND(voucher.minOrderValue)}</span>}
            </span>
            <button type="button" onClick={() => void copy(voucher.code)} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 font-bold cursor-pointer shrink-0">Chép mã</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
