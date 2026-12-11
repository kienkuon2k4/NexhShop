'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { SORT_LABELS, type ListingSort } from '@/utils/catalog-filter';

/** Chọn cách sắp xếp; `options` kèm đường dẫn của danh sách khi sắp xếp theo cách đó. */
export function SortSelect({ value, options }: { value: ListingSort; options: { sort: ListingSort; href: string }[] }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-slate-500 font-medium shrink-0">
      <span>Sắp xếp</span>
      <select
        value={value}
        onChange={event => router.push(options.find(option => option.sort === event.target.value)!.href)}
        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-bold outline-none focus:border-amber-400 cursor-pointer"
      >
        {options.map(({ sort }) => <option key={sort} value={sort}>{SORT_LABELS[sort]}</option>)}
      </select>
    </label>
  );
}
