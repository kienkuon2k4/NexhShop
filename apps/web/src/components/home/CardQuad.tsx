import React from 'react';
import Link from 'next/link';
import { effectiveUnitPrice } from '@nextshop/contracts';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import type { HomeSections } from '@/lib/catalog-server';
import { discountPercent } from '@/lib/product';
import type { Product } from '@/types';
import { CATEGORY_LABELS } from '@/utils/catalog-filter';
import { formatVND } from '@/utils/format';

const cardClass = 'p-4 rounded-2xl shadow-xs border flex flex-col justify-between hover:shadow-md transition';

/** Bốn ô nổi bật của trang chủ: ngành hàng (sản phẩm nổi bật) và flash sale đang chạy. */
export function CardQuad({ categories, flashSales }: Pick<HomeSections, 'categories' | 'flashSales'>) {
  const filled = categories.filter(section => section.products.length > 0);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {filled.slice(0, flashSales.length ? 3 : 4).map(section => (
        <section key={section.category} className={`${cardClass} bg-white border-slate-200`}>
          <div>
            <h2 className="font-extrabold text-sm text-slate-900 mb-3">{CATEGORY_LABELS[section.category]}</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {section.products.map(product => <Tile key={product.id} product={product} />)}
            </div>
          </div>
          <Link href={routes.home({ category: section.category })} className="text-xs text-[#007185] hover:underline font-bold mt-4 block">
            Xem {section.total} sản phẩm &rarr;
          </Link>
        </section>
      ))}
      {flashSales.length > 0 && <FlashCard product={flashSales[0]} />}
    </div>
  );
}

function Tile({ product }: { product: Product }) {
  return (
    <Link href={routes.product(product.slug)} className="group min-w-0">
      <div className="h-24 bg-slate-50 rounded-xl overflow-hidden border border-slate-100 relative">
        <ProductImage src={product.image} alt={product.title} sizes="(min-width: 1024px) 160px, (min-width: 640px) 22vw, 45vw" category={product.category}
          className="group-hover:scale-105 transition" />
      </div>
      <p className="mt-1 text-slate-800 font-semibold group-hover:text-amber-600 truncate text-[11px]">{product.title}</p>
    </Link>
  );
}

function FlashCard({ product }: { product: Product }) {
  const price = effectiveUnitPrice(product);
  const percentOff = discountPercent(product.price, price);
  return (
    <section className={`${cardClass} bg-gradient-to-b from-amber-50 to-white border-amber-200`}>
      <div>
        <div className="flex items-center justify-between mb-2 gap-2">
          <h2 className="font-black text-amber-950 text-sm">⚡ FLASH SALE</h2>
          <span className="text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">Đang diễn ra</span>
        </div>
        <Link href={routes.product(product.slug)} className="block group text-xs">
          <div className="h-32 bg-white rounded-xl overflow-hidden border border-amber-200 relative mb-2">
            <ProductImage src={product.image} alt={product.title} sizes="(min-width: 1024px) 330px, (min-width: 640px) 45vw, 90vw" category={product.category}
              className="group-hover:scale-105 transition" />
            {percentOff && (
              <span className="absolute top-2 left-2 bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded">GIẢM {percentOff}%</span>
            )}
          </div>
          <p className="flex items-baseline gap-2">
            <span className="text-rose-700 font-black text-base">{formatVND(price)}</span>
            {percentOff && <span className="text-slate-400 line-through">{formatVND(product.price)}</span>}
          </p>
          <p className="font-semibold text-slate-900 group-hover:text-amber-700 line-clamp-1 mt-1">{product.title}</p>
          {product.flashSaleRemaining !== undefined && (
            <p className="text-[11px] text-rose-700 font-bold mt-1">Còn {product.flashSaleRemaining} suất giá flash sale</p>
          )}
        </Link>
      </div>
      <Link
        href={routes.home({ category: 'flash' })}
        className="mt-3 w-full py-2 bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black rounded-xl text-xs text-center shadow-xs transition active:scale-95"
      >
        Săn Deal Chớp Nhoáng Ngay
      </Link>
    </section>
  );
}
