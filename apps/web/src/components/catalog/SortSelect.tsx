'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { routes } from '@/components/marketplace/routes';
import { SORT_LABELS, sortOptions, type ListingSort, type ListingState } from '@/utils/catalog-filter';

export function SortSelect({ state }: { state: ListingState }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-slate-500 font-medium shrink-0">
      <span>Sắp xếp</span>
      <select
        value={state.sort}
        onChange={event => router.push(routes.home({ ...state, sort: event.target.value as ListingSort, page: 1 }))}
        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-bold outline-none focus:border-amber-400 cursor-pointer"
      >
        {sortOptions(state.q).map(option => <option key={option} value={option}>{SORT_LABELS[option]}</option>)}
      </select>
    </label>
  );
}
