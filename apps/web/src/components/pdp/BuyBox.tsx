'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, MapPin, ShieldCheck, ShoppingCart, Truck, XCircle, Zap } from 'lucide-react';
import { SHIPPING_FEE_PER_SHOP, variantStock } from '@nextshop/contracts';
import { WishlistButton } from '@/components/catalog/WishlistButton';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { useAuth } from '@/context/AuthContext';
import { defaultVariant, isAvailable } from '@/lib/product';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';
import { MAX_LINE_QUANTITY } from '@/utils/cart-storage';

const buttonClass = 'w-full py-2.5 font-bold text-xs rounded-xl shadow-xs transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** Hộp mua hàng. `variant`: phân loại đã chọn; `onMissingVariant`: bấm mua khi chưa chọn phân loại. */
export function BuyBox({ product, variant, price, fromPrice, onMissingVariant }: {
  product: Product;
  variant: string | undefined;
  price: number;
  /** Chưa chọn phân loại và các phân loại khác giá: `price` là giá thấp nhất. */
  fromPrice: boolean;
  onMissingVariant: () => void;
}) {
  const { addToCart, buyNow, openBuyer } = useMarketplace();
  const { currentUser, addresses } = useAuth();
  const [quantity, setQuantity] = useState(1);
  const stock = isAvailable(product) ? variantStock(product, variant) : 0;
  const available = stock !== 0;
  const address = addresses.find(item => item.isDefault) ?? addresses[0];
  const max = Math.min(stock ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY);

  const buy = (action: (product: Product, quantity: number, variant?: string) => void) => () => {
    if (product.variants && !variant && !defaultVariant(product)) return onMissingVariant();
    action(product, Math.min(quantity, max), variant);
  };

  return (
    <div className="border border-slate-300 rounded-xl p-4 bg-white shadow-sm space-y-3 sticky top-28 text-xs">
      <div className="text-2xl font-black text-rose-700">
        {fromPrice && <span className="text-sm font-bold">Từ </span>}
        {formatVND(price)}
      </div>

      <div className="text-slate-700 leading-relaxed flex items-start gap-1.5">
        <Truck className="w-4 h-4 text-amber-500 shrink-0" />
        <span>
          Giao hỏa tốc hoặc tiêu chuẩn, phí {formatVND(SHIPPING_FEE_PER_SHOP)} mỗi gian hàng.{' '}
          <Link href={routes.help('giao-hang')} className="text-[#007185] hover:underline">Chi tiết</Link>
        </span>
      </div>

      {currentUser && (
        <button type="button" onClick={() => openBuyer('addresses')} className="text-[#007185] hover:underline cursor-pointer flex items-center gap-1 font-medium text-left">
          <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>{address ? `Giao đến: ${address.district || address.ward}, ${address.city}` : 'Thêm địa chỉ nhận hàng'}</span>
        </button>
      )}

      <div className={`text-sm font-bold flex items-center gap-1.5 ${available ? 'text-emerald-700' : 'text-rose-700'}`}>
        {available ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
        <span>{!available ? (variant && isAvailable(product) ? 'Phân loại này tạm hết hàng' : 'Tạm hết hàng') : stock === undefined ? 'Còn hàng' : `Còn ${stock} sản phẩm`}</span>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <span className="text-slate-600 font-medium">Số lượng:</span>
        <QuantityStepper label="Số lượng" value={Math.min(quantity, Math.max(1, max))} max={max} onChange={setQuantity} disabled={!available} />
      </div>

      <div className="space-y-2 pt-2">
        <button type="button" onClick={buy(addToCart)} disabled={!available} className={`${buttonClass} bg-amber-400 hover:bg-amber-300 text-slate-950`}>
          <ShoppingCart className="w-4 h-4" />
          <span>Thêm vào giỏ hàng</span>
        </button>
        <button type="button" onClick={buy(buyNow)} disabled={!available} className={`${buttonClass} bg-orange-500 hover:bg-orange-400 text-white`}>
          <Zap className="w-4 h-4 fill-white text-white" />
          <span>Mua ngay</span>
        </button>
        <WishlistButton product={product} label className="w-full" />
      </div>

      <dl className="text-slate-500 pt-3 border-t border-slate-100 space-y-1.5">
        <div className="flex justify-between gap-2">
          <dt>Bán bởi</dt>
          <dd className="text-slate-900 font-semibold text-right">{product.shopName || product.brand}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Trả hàng</dt>
          <dd><Link href={routes.help('doi-tra')} className="text-[#007185] hover:underline">Chính sách trả hàng</Link></dd>
        </div>
      </dl>

      <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 text-slate-500 text-[11px]">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
        <span>Thanh toán khi nhận hàng, VietQR hoặc thẻ</span>
      </div>
    </div>
  );
}
