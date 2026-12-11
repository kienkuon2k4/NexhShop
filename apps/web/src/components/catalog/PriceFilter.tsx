'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { routes } from '@/components/marketplace/routes';
import type { ListingState } from '@/utils/catalog-filter';

/** Chỉ giữ chữ số, thêm dấu chấm hàng nghìn cho dễ đọc. */
const toDigits = (value: string) => value.replace(/\D/g, '').slice(0, 10);
const display = (digits: string) => (digits ? Number(digits).toLocaleString('vi-VN') : '');

/** Tự nhập khoảng giá. Khoảng giá trên URL đổi thì đổi `key` để ô nhập theo. */
export function PriceFilter({ state }: { state: ListingState }) {
  const router = useRouter();
  const [min, setMin] = useState(state.filters.minPrice?.toString() ?? '');
  const [max, setMax] = useState(state.filters.maxPrice?.toString() ?? '');

  const apply = (event: React.FormEvent) => {
    event.preventDefault();
    const [low, high] = [Number(min) || undefined, Number(max) || undefined];
    const [minPrice, maxPrice] = low && high && low > high ? [high, low] : [low, high];
    router.push(routes.home({ ...state, filters: { ...state.filters, minPrice, maxPrice }, page: 1 }), { scroll: false });
  };
  const input = (value: string, set: (digits: string) => void, label: string, placeholder: string) => (
    <input value={display(value)} onChange={event => set(toDigits(event.target.value))} inputMode="numeric" aria-label={label} placeholder={placeholder}
      className="w-24 px-2 py-1 rounded-lg border border-slate-200 bg-white outline-none focus:border-amber-400" />
  );

  return (
    <form onSubmit={apply} className="flex items-center gap-1.5 shrink-0">
      {input(min, setMin, 'Giá từ', 'Từ ₫')}
      <span className="text-slate-400">-</span>
      {input(max, setMax, 'Giá đến', 'Đến ₫')}
      <button type="submit" className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer">Áp dụng</button>
    </form>
  );
}
