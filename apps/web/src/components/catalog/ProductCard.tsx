'use client';

import React from 'react';
import Link from 'next/link';
import { BadgeCheck, Eye, Flame, ShoppingCart, Sparkles, Star, Store } from 'lucide-react';
import { effectiveUnitPrice } from '@nextshop/contracts';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { defaultVariant, discountPercent, hasPriceRange, isAvailable, isOnFlashSale } from '@/lib/product';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';
import { WishlistButton } from './WishlistButton';

const actionClass = 'flex-1 py-1.5 rounded-xl font-bold text-[11px] transition shadow-xs flex items-center justify-center gap-1';

/** Thẻ sản phẩm trong lưới và băng chuyền. `sizes`: bề rộng ảnh theo màn hình (xem next/image). */
export function ProductCard({ product, sizes, eager = false, className = '' }: {
  product: Product;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  const { addToCart } = useMarketplace();
  const href = routes.product(product.slug);
  const onFlashSale = isOnFlashSale(product);
  const price = effectiveUnitPrice(product);
  const priceBefore = onFlashSale ? product.price : product.originalPrice;
  const percentOff = discountPercent(priceBefore, price);
  // Nhiều phân loại thì phải chọn ở trang sản phẩm rồi mới mua được.
  const mustChoose = !!product.variants && !defaultVariant(product);

  return (
    <article className={`relative border border-slate-200/80 rounded-2xl p-2 sm:p-2.5 hover:shadow-xl transition-all duration-200 flex flex-col justify-between bg-white group hover:border-amber-400/80 text-xs ${className}`}>
      <WishlistButton product={product} className="absolute top-3.5 right-3.5 z-10" />
      <Link href={href} className="block">
        <div className="h-32 sm:h-40 bg-slate-50 rounded-xl overflow-hidden mb-2 border border-slate-100 relative">
          <ProductImage
            src={product.image}
            alt={product.title}
            sizes={sizes}
            category={product.category}
            eager={eager}
            className="group-hover:scale-105 transition duration-300"
          />
          <div className="absolute top-1.5 left-1.5 flex flex-col items-start gap-1">
            {product.isMall && (
              <span className="bg-rose-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-xs flex items-center gap-0.5">
                <BadgeCheck className="w-2.5 h-2.5" /> Chính Hãng
              </span>
            )}
            {product.isSponsored && (
              <span className="bg-amber-400/95 text-slate-950 text-[9px] font-black px-1.5 py-0.5 rounded shadow-xs flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5 fill-slate-950" /> Tài Trợ
              </span>
            )}
          </div>
          {(onFlashSale || percentOff) && (
            <span className={`absolute bottom-1.5 right-1.5 text-[9px] font-black px-1.5 py-0.5 rounded shadow-xs flex items-center gap-0.5 ${
              onFlashSale ? 'bg-rose-600 text-white' : 'bg-amber-400 text-slate-950'
            }`}>
              {onFlashSale && <Flame className="w-2.5 h-2.5 fill-white" />}
              {onFlashSale && 'FLASH SALE '}
              {percentOff && `-${percentOff}%`}
            </span>
          )}
          {!isAvailable(product) && (
            <span className="absolute inset-0 bg-slate-900/50 text-white font-black flex items-center justify-center">Hết hàng</span>
          )}
        </div>

        <p className="flex items-center gap-1 text-[10px] text-slate-500 font-semibold truncate">
          <Store className="w-3 h-3 text-amber-500 shrink-0" />
          <span className="truncate">{product.shopName || product.brand}</span>
        </p>
        <h3 className="font-semibold text-slate-900 group-hover:text-amber-700 line-clamp-2 mt-1 h-9 leading-snug" title={product.title}>
          {product.title}
        </h3>

        <div className="flex items-center text-[11px] my-1.5">
          <Star className={`w-3 h-3 mr-1 shrink-0 ${product.reviewsCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
          {product.reviewsCount > 0 ? (
            <><span className="font-bold text-slate-800 mr-1">{product.rating}</span><span className="text-slate-400">({product.reviewsCount})</span></>
          ) : <span className="text-slate-400 text-[10px]">Chưa có đánh giá</span>}
          {product.soldCount > 0 && <span className="text-slate-500 text-[10px] truncate"><span className="text-slate-300 mx-1">|</span>Đã bán {product.soldCount}</span>}
        </div>

        <div className="flex items-baseline gap-1.5 flex-wrap">
          <span className="text-rose-700 font-black text-sm">
            {hasPriceRange(product) && <span className="text-[10px] font-bold">Từ </span>}
            {formatVND(price)}
          </span>
          {percentOff && priceBefore && <span className="text-[10px] text-slate-400 line-through">{formatVND(priceBefore)}</span>}
        </div>
      </Link>

      <div className="pt-2.5 mt-1.5 border-t border-slate-100 flex items-center gap-1.5">
        {mustChoose ? (
          <Link href={href} className={`${actionClass} bg-amber-100 hover:bg-amber-200 text-amber-950`}>Chọn phân loại</Link>
        ) : (
          <button
            type="button"
            onClick={() => addToCart(product)}
            disabled={!isAvailable(product)}
            className={`${actionClass} bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <ShoppingCart className="w-3 h-3" />
            <span>{isAvailable(product) ? 'Thêm Giỏ' : 'Hết hàng'}</span>
          </button>
        )}
        <Link
          href={href}
          className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition"
          title="Xem chi tiết"
          aria-label={`Xem chi tiết ${product.title}`}
        >
          <Eye className="w-3.5 h-3.5" />
        </Link>
      </div>
    </article>
  );
}
