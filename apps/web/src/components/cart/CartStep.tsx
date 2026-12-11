'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Lock, Store, Trash2, TriangleAlert } from 'lucide-react';
import { SHIPPING_FEE_PER_SHOP, effectiveUnitPrice, variantPrice } from '@nextshop/contracts';
import { WishlistButton } from '@/components/catalog/WishlistButton';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { useAuth } from '@/context/AuthContext';
import { isOnFlashSale } from '@/lib/product';
import type { CartItem } from '@/types';
import { groupByShop, lineLimits } from '@/utils/cart-checks';
import { MAX_LINE_QUANTITY } from '@/utils/cart-storage';
import { formatVND } from '@/utils/format';
import { PriceSummary } from './PriceSummary';
import { VoucherBox } from './VoucherBox';
import type { VoucherState } from './use-voucher';

/** Bước 1: xem lại giỏ hàng. `problems`: lý do từng dòng chưa đặt được (cùng thứ tự với `items`). */
export function CartStep({ items, problems, blocked, voucher }: {
  items: CartItem[];
  problems: (string | null)[];
  blocked: boolean;
  voucher: VoucherState;
}) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const { openLogin } = useMarketplace();
  const limits = lineLimits(items, MAX_LINE_QUANTITY);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  const proceed = () => {
    if (currentUser) return router.push(routes.checkout);
    openLogin('Đăng nhập để đặt hàng. Giỏ hàng của bạn vẫn được giữ nguyên.');
  };

  return (
    <div className="space-y-4">
      <Link href={routes.home()} className="inline-flex items-center gap-1.5 text-xs text-[#007185] hover:underline font-semibold">
        <ArrowLeft className="w-4 h-4" /> Tiếp tục mua sắm
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section aria-label="Sản phẩm trong giỏ" className="lg:col-span-8 space-y-4">
          <h1 className="text-xl font-black text-slate-900">Giỏ hàng <span className="text-slate-500 text-sm font-semibold">({count} sản phẩm)</span></h1>
          {groupByShop(items).map(shop => (
            <div key={shop.sellerId} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <h2 className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-slate-900 flex items-center gap-1.5"><Store className="w-4 h-4 text-amber-500" /> {shop.sellerId ? <Link href={routes.shop(shop.sellerId)} className="hover:underline">{shop.shopName}</Link> : shop.shopName}</span>
                <span className="text-slate-500">Phí vận chuyển {formatVND(SHIPPING_FEE_PER_SHOP)}</span>
              </h2>
              <ul className="divide-y divide-slate-100">
                {shop.indexes.map(index => (
                  <CartLine
                    key={`${items[index].product.id}|${items[index].selectedVariant ?? ''}`}
                    item={items[index]}
                    problem={problems[index]}
                    limit={limits[index]}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>

        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-28">
          <VoucherBox voucher={voucher} />
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 text-xs">
            <PriceSummary pricing={voucher.pricing} voucherCode={voucher.applied?.code} />
            {problems.some(Boolean) && (
              <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-start gap-2">
                <TriangleAlert className="w-4 h-4 shrink-0" /> Có sản phẩm chưa đặt được. Hãy xem dòng chữ đỏ ở từng sản phẩm.
              </p>
            )}
            <button
              type="button"
              onClick={proceed}
              disabled={blocked}
              className="w-full py-3.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl shadow-md cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {!currentUser && <Lock className="w-4 h-4" />}
              {currentUser ? 'Tiến hành đặt hàng' : 'Đăng nhập để đặt hàng'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CartLine({ item, problem, limit }: { item: CartItem; problem: string | null; limit: number }) {
  const { updateCartQuantity, changeCartVariant, removeFromCart } = useMarketplace();
  const { product, quantity, selectedVariant } = item;
  const line = { productId: product.id, variant: selectedVariant };
  const price = effectiveUnitPrice(product, selectedVariant);
  const priceBefore = isOnFlashSale(product) ? variantPrice(product, selectedVariant) : price;
  const href = routes.product(product.slug);
  const options = product.variants?.options ?? [];
  const knownVariant = options.some(option => option.label === selectedVariant);

  return (
    <li className="p-4 sm:p-5 flex gap-3 sm:gap-4 text-xs" data-testid="cart-line">
      <Link href={href} className="w-20 h-20 bg-slate-50 border border-slate-200 rounded-xl overflow-hidden shrink-0 relative">
        <ProductImage src={product.image} alt={product.title} sizes="80px" category={product.category} />
      </Link>

      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex justify-between items-start gap-3">
          <h3 className="font-bold text-sm text-slate-900 leading-snug">
            <Link href={href} className="hover:text-amber-700">{product.title}</Link>
          </h3>
          <div className="text-right shrink-0">
            <div className="font-black text-sm text-rose-700">{formatVND(price * quantity)}</div>
            <div className="text-[11px] text-slate-500">
              {priceBefore > price && <span className="line-through mr-1">{formatVND(priceBefore)}</span>}
              {formatVND(price)} / sản phẩm
            </div>
          </div>
        </div>

        {product.variants && (
          <label className="inline-flex items-center gap-2">
            <span className="text-slate-600 font-medium">{product.variants.name}:</span>
            <select
              value={knownVariant ? selectedVariant : ''}
              onChange={event => changeCartVariant(line, event.target.value)}
              className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-bold text-slate-900 max-w-[220px]"
            >
              {!knownVariant && <option value="" disabled>Chọn phân loại</option>}
              {options.map(option => (
                <option key={option.label} value={option.label} disabled={option.stockQuantity === 0 && option.label !== selectedVariant}>
                  {option.label}{option.stockQuantity === 0 && ' (hết hàng)'}
                </option>
              ))}
            </select>
          </label>
        )}

        {problem && <p role="alert" className="text-rose-700 font-bold">{problem}</p>}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <QuantityStepper
            label={`Số lượng ${product.title}`}
            value={quantity}
            max={limit}
            onChange={value => updateCartQuantity(line, value)}
          />
          <WishlistButton product={product} label />
          <button
            type="button"
            onClick={() => removeFromCart(line)}
            className="flex items-center gap-1 text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Xóa
          </button>
        </div>
      </div>
    </li>
  );
}
