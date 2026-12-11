import React from 'react';
import Link from 'next/link';
import { Pagination } from '@/components/catalog/Pagination';
import { ProductCard } from '@/components/catalog/ProductCard';
import { CARD_SIZES, PAGE_SIZE } from '@/components/catalog/ProductListing';
import { SortSelect } from '@/components/catalog/SortSelect';
import { routes } from '@/components/marketplace/routes';
import { getShopProducts } from '@/lib/catalog-server';
import { sortOptions, type ListingState } from '@/utils/catalog-filter';

/** Sản phẩm của gian hàng, sắp xếp và phân trang theo URL. */
export async function ShopProducts({ sellerId, state }: { sellerId: string; state: ListingState }) {
  const { sort, page } = state;
  const { products, total } = await getShopProducts(sellerId, state, PAGE_SIZE);
  return (
    <section aria-label="Sản phẩm của gian hàng" className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <h2 className="text-sm sm:text-base font-black text-slate-900">Sản phẩm <span className="text-slate-500 font-semibold">({total})</span></h2>
        {total > 1 && <SortSelect value={sort} options={sortOptions('').map(option => ({ sort: option, href: routes.shop(sellerId, { sort: option }) }))} />}
      </div>
      {products.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
          {products.map((product, index) => <ProductCard key={product.id} product={product} sizes={CARD_SIZES} eager={index < 5} />)}
        </div>
      ) : (
        <p className="py-12 text-center text-slate-600">
          {total > 0
            ? <>Trang này không có sản phẩm. <Link href={routes.shop(sellerId, { sort })} className="text-amber-700 font-bold underline">Về trang đầu</Link></>
            : 'Gian hàng chưa có sản phẩm nào đang bán.'}
        </p>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefOf={target => routes.shop(sellerId, { sort, page: target })} />
    </section>
  );
}
