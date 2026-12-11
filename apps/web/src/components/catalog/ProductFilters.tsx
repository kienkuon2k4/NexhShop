import React from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';
import { PRICE_RANGES, hasFilters, type ListingFilters, type ListingState } from '@/utils/catalog-filter';
import { PriceFilter } from './PriceFilter';

const rowClass = 'flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full custom-scroll whitespace-nowrap';

/** Bộ lọc của danh sách sản phẩm: mỗi lựa chọn là một link, bấm lại thì bỏ chọn. */
export function ProductFilters({ state }: { state: ListingState }) {
  const { filters } = state;
  const hrefOf = (changes: ListingFilters) => routes.home({ ...state, filters: { ...filters, ...changes }, page: 1 });

  return (
    <div role="group" aria-label="Bộ lọc" className="space-y-1.5">
      <div className={rowClass}>
        <span className="text-slate-500 font-medium">Giá</span>
        {PRICE_RANGES.map(({ label, minPrice, maxPrice }) => {
          const active = filters.minPrice === minPrice && filters.maxPrice === maxPrice;
          return <Chip key={label} active={active} href={hrefOf(active ? { minPrice: undefined, maxPrice: undefined } : { minPrice, maxPrice })}>{label}</Chip>;
        })}
        <PriceFilter key={`${filters.minPrice}-${filters.maxPrice}`} state={state} />
      </div>
      <div className={rowClass}>
        <span className="text-slate-500 font-medium">Lọc</span>
        {[4, 3].map(stars => (
          <Chip key={stars} active={filters.minRating === stars} href={hrefOf({ minRating: filters.minRating === stars ? undefined : stars })}>Từ {stars} sao</Chip>
        ))}
        <Chip active={!!filters.inStock} href={hrefOf({ inStock: filters.inStock ? undefined : true })}>Còn hàng</Chip>
        <Chip active={!!filters.mall} href={hrefOf({ mall: filters.mall ? undefined : true })}>Chính hãng</Chip>
        {hasFilters(state) && (
          <Link href={routes.home({ ...state, filters: {}, page: 1 })} scroll={false} prefetch={false} className="inline-flex items-center gap-1 px-2 py-1 font-bold text-rose-700 hover:underline shrink-0">
            <X className="w-3.5 h-3.5" /> Xóa bộ lọc
          </Link>
        )}
      </div>
    </div>
  );
}

function Chip({ active, href, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} prefetch={false} rel="nofollow" aria-current={active ? 'true' : undefined}
      className={`px-2.5 py-1 rounded-lg border font-semibold transition shrink-0 ${active ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-200 hover:border-slate-400 text-slate-700'}`}>
      {children}
    </Link>
  );
}
