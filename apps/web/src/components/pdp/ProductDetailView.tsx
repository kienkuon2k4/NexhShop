'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, FileText, Flame, Sparkles, Star, Store } from 'lucide-react';
import { effectiveUnitPrice, variantPrice } from '@nextshop/contracts';
import { ChatShopButton } from '@/components/chat/ChatShopButton';
import { routes } from '@/components/marketplace/routes';
import { notify } from '@/lib/notify';
import { defaultVariant, discountPercent, hasPriceRange, isAvailable, isOnFlashSale } from '@/lib/product';
import { useProducts } from '@/lib/use-products';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';
import { BuyBox } from './BuyBox';
import { CompanionsPanel } from './CompanionsPanel';
import { ProductGallery } from './ProductGallery';
import { ReviewsSection } from './ReviewsSection';

/** Giá và tồn kho trên trang đang mở được làm mới sau chừng này. */
const REFRESH_MS = 30_000;

export function ProductDetailView({ product: initial, companions, shopProductCount }: {
  /** Dữ liệu lúc server dựng trang. */
  product: Product;
  companions: Product[];
  shopProductCount: number;
}) {
  const live = useProducts([initial.id], REFRESH_MS);
  const removed = live.ready && !live.products.has(initial.id);
  const latest = live.products.get(initial.id) ?? initial;
  const product = removed ? { ...latest, inStock: false, stockQuantity: 0 } : latest;

  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [highlightVariants, setHighlightVariants] = useState(false);
  const variantsRef = useRef<HTMLFieldSetElement>(null);
  // Người bán vừa bỏ phân loại đang chọn: coi như chưa chọn.
  const variant = product.variants?.options.some(option => option.label === chosen) ? chosen : defaultVariant(product);
  const onMissingVariant = () => {
    setHighlightVariants(true);
    variantsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    notify.info(`Hãy chọn ${product.variants?.name.toLowerCase() ?? 'phân loại'} trước khi mua.`, { key: 'variant' });
  };

  const regularPrice = variantPrice(product, variant);
  const price = effectiveUnitPrice(product, variant);
  const onFlashSale = isOnFlashSale(product);
  const fromPrice = !variant && hasPriceRange(product);
  const priceBefore = onFlashSale ? regularPrice : product.originalPrice;
  const percentOff = discountPercent(priceBefore, price);

  return (
    <div className="space-y-6 text-xs">
      <nav aria-label="Đường dẫn" className="text-slate-500 flex items-center gap-1.5 flex-wrap">
        <Link href={routes.home()} className="hover:text-amber-600 font-medium">Trang chủ NextShop</Link>
        <span>&rsaquo;</span>
        <Link href={routes.home({ category: product.category })} className="hover:text-amber-600">{product.categoryName}</Link>
        <span>&rsaquo;</span>
        <span className="text-slate-800 font-semibold truncate max-w-sm">{product.title}</span>
      </nav>

      {removed && (
        <p role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">Sản phẩm này vừa ngừng bán.</p>
      )}

      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5">
          <ProductGallery product={product} percentOff={percentOff} />
        </div>

        <div className="lg:col-span-4 space-y-3.5">
          <div className="flex items-center gap-2 flex-wrap">
            {product.isMall && (
              <span className="bg-rose-600 text-white px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide">Chính Hãng</span>
            )}
            {product.isSponsored && (
              <span className="bg-amber-400 text-slate-950 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide flex items-center gap-1 border border-amber-300 shadow-2xs">
                <Sparkles className="w-3 h-3 fill-slate-950" /> Tài Trợ
              </span>
            )}
            <span className="text-slate-600 font-bold">Thương hiệu: {product.brand}</span>
            <ShopLink product={product} className="text-amber-900 font-bold flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 text-[11px]">
              <Store className="w-3.5 h-3.5 text-amber-600" /> Shop: {product.shopName || product.brand}
            </ShopLink>
          </div>

          <h1 className="text-base md:text-lg font-bold text-slate-900 leading-snug">{product.title}</h1>

          <div className="flex items-center gap-3 flex-wrap">
            <a href="#danh-gia" className="flex items-center text-slate-600 hover:underline">
              <Star className={`w-4 h-4 mr-1 ${product.reviewsCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
              {product.reviewsCount > 0
                ? <><span className="font-extrabold text-slate-900 mr-1 text-sm">{product.rating}</span>({product.reviewsCount} đánh giá)</>
                : 'Chưa có đánh giá'}
            </a>
            <span className="text-slate-300">|</span>
            <span className="text-slate-700 font-bold">Đã bán {product.soldCount}</span>
          </div>

          {onFlashSale ? (
            <div className="rounded-2xl bg-gradient-to-r from-rose-600 to-orange-500 text-white overflow-hidden shadow-sm">
              <div className="px-4 py-2 bg-black/15 flex items-center justify-between gap-2 font-bold">
                <span className="flex items-center gap-1.5 uppercase"><Flame className="w-4 h-4 fill-white" /> Flash sale</span>
                <span className="text-[11px] text-amber-200 text-right">
                  {product.flashSaleSlot || 'Đang diễn ra'}
                  {product.flashSaleRemaining !== undefined && ` · Còn ${product.flashSaleRemaining} suất`}
                </span>
              </div>
              <Price price={price} fromPrice={fromPrice} before={percentOff ? regularPrice : undefined} percentOff={percentOff} inverted />
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200">
              <Price price={price} fromPrice={fromPrice} before={percentOff ? priceBefore : undefined} percentOff={percentOff} />
            </div>
          )}

          {product.variants && (
            <fieldset
              ref={variantsRef}
              className={`space-y-2 rounded-xl p-2 -mx-2 ${highlightVariants && !variant ? 'ring-2 ring-rose-400 bg-rose-50/50' : ''}`}
            >
              <legend className="text-slate-700 float-left w-full mb-2">
                {product.variants.name}: <strong className="text-slate-900">{variant ?? 'Chưa chọn'}</strong>
              </legend>
              <div className="flex flex-wrap gap-2 clear-both">
                {product.variants.options.map(option => {
                  const optionPrice = effectiveUnitPrice(product, option.label);
                  const soldOut = !isAvailable(product) || option.stockQuantity === 0;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      disabled={soldOut && variant !== option.label}
                      aria-pressed={variant === option.label}
                      onClick={() => setChosen(option.label)}
                      className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition border-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200 ${
                        variant === option.label
                          ? 'border-amber-500 bg-amber-50/60 text-slate-950 shadow-xs'
                          : 'border-slate-200 hover:border-slate-400 bg-white text-slate-700'
                      }`}
                    >
                      {option.label}{hasPriceRange(product) && ` - ${formatVND(optionPrice)}`}{soldOut && ' (hết hàng)'}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {product.bulletPoints.length > 0 && (
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <h2 className="font-extrabold text-slate-900">Đặc điểm nổi bật:</h2>
              <ul className="text-slate-700 space-y-1.5 list-disc pl-4 leading-relaxed">
                {product.bulletPoints.map((point, index) => <li key={index}>{point}</li>)}
              </ul>
            </div>
          )}
        </div>

        <div className="lg:col-span-3">
          <BuyBox product={product} variant={variant} price={price} fromPrice={fromPrice} onMissingVariant={onMissingVariant} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
              <FileText className="w-5 h-5 text-amber-500" /> Thông Số Sản Phẩm
            </h2>
            <dl className="divide-y divide-slate-100">
              <Spec label="Ngành hàng" value={product.categoryName} />
              <Spec label="Thương hiệu" value={product.brand} />
              <Spec label="Tình trạng kho" value={!isAvailable(product) ? 'Tạm hết hàng' : product.stockQuantity === undefined ? 'Còn hàng' : `Còn ${product.stockQuantity} sản phẩm`} />
              {product.specifications?.map((spec, index) => <Spec key={index} label={spec.label} value={spec.value} />)}
            </dl>
          </section>

          <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="font-bold text-sm text-slate-900 border-b border-slate-200 pb-3">Mô Tả Sản Phẩm</h2>
            <p className={`leading-relaxed whitespace-pre-line break-words ${product.fullDescription ? 'text-slate-700' : 'text-slate-400'}`}>
              {product.fullDescription || 'Người bán chưa thêm mô tả chi tiết.'}
            </p>
          </section>

          <div id="danh-gia" className="scroll-mt-40">
            <ReviewsSection product={product} />
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <CompanionsPanel product={product} variant={variant} companions={companions} onMissingVariant={onMissingVariant} />

          <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0"><Store className="w-5 h-5" /></span>
            <div className="min-w-0">
              <h2 className="font-extrabold text-slate-900 text-sm truncate">{product.shopName || product.brand}</h2>
              <p className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                {product.isMall && <span className="text-emerald-600 font-bold flex items-center gap-0.5"><BadgeCheck className="w-3 h-3" /> Gian hàng chính hãng</span>}
                {shopProductCount > 0 && <span>{shopProductCount} sản phẩm đang bán</span>}
              </p>
            </div>
            {product.sellerId && (
              <div className="ml-auto flex flex-col gap-1.5 shrink-0">
                <Link href={routes.shop(product.sellerId)} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold text-center">Xem shop</Link>
                <ChatShopButton sellerId={product.sellerId} shopName={product.shopName || product.brand} product={{ id: product.id, title: product.title }}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950" />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** Nhãn mở trang gian hàng của sản phẩm. */
const ShopLink = ({ product: { sellerId }, className, children }: { product: Product; className: string; children: React.ReactNode }) => (sellerId
  ? <Link href={routes.shop(sellerId)} className={`${className} hover:underline`}>{children}</Link>
  : <span className={className}>{children}</span>);

function Price({ price, fromPrice, before, percentOff, inverted = false }: {
  price: number;
  fromPrice: boolean;
  /** Giá gạch ngang. */
  before?: number;
  percentOff: number | null;
  /** Chữ trắng trên nền màu (khối flash sale). */
  inverted?: boolean;
}) {
  return (
    <div className="p-3.5 flex items-baseline gap-2.5 flex-wrap">
      <span className={`text-2xl font-black ${inverted ? 'text-white' : 'text-rose-700'}`}>
        {fromPrice && <span className="text-sm font-bold">Từ </span>}{formatVND(price)}
      </span>
      {before !== undefined && <span className={`line-through ${inverted ? 'text-white/70' : 'text-slate-400'}`}>{formatVND(before)}</span>}
      {percentOff && (
        <span className={`px-2 py-0.5 rounded-full font-black ${inverted ? 'bg-white text-rose-700' : 'bg-rose-100 text-rose-700'}`}>-{percentOff}%</span>
      )}
    </div>
  );
}

const Spec = ({ label, value }: { label: string; value: string }) => (
  <div className="py-2.5 flex">
    <dt className="w-44 text-slate-400 font-medium shrink-0">{label}</dt>
    <dd className="text-slate-800 font-semibold">{value}</dd>
  </div>
);
