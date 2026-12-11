import React from 'react';
import Link from 'next/link';
import { Star } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import type { CartItem } from '@/types';
import { formatVND } from '@/utils/format';

/** Một dòng sản phẩm trong đơn (dữ liệu chụp lại lúc đặt). `onReview`: có nút đánh giá; `reviewed`: đã đánh giá rồi. */
export function OrderItem({ item, onReview, reviewed = false }: { item: CartItem; onReview?: () => void; reviewed?: boolean }) {
  const { product, quantity, selectedVariant } = item;
  const title = <span className="font-bold text-slate-900">{product.title}</span>;
  return (
    <li className="py-3 first:pt-0 last:pb-0 flex items-center gap-3">
      <span className="w-14 h-14 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden shrink-0 relative">
        <ProductImage src={product.image} alt="" sizes="56px" category={product.category} />
      </span>
      <div className="flex-1 min-w-0">
        {product.slug ? <Link href={routes.product(product.slug)} className="hover:underline">{title}</Link> : title}
        <div className="text-slate-500 mt-0.5">
          {selectedVariant && <>Phân loại: <span className="font-semibold text-slate-700">{selectedVariant}</span> · </>}
          x{quantity}
        </div>
        {onReview && reviewed && <p className="mt-1 text-emerald-700 font-semibold flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" /> Đã đánh giá</p>}
        {onReview && !reviewed && (
          <button type="button" onClick={onReview} className="mt-1 text-amber-700 font-bold hover:underline cursor-pointer flex items-center gap-1">
            <Star className="w-3.5 h-3.5" /> Đánh giá
          </button>
        )}
      </div>
      <div className="text-right shrink-0">
        <div className="font-black text-rose-700 text-sm">{formatVND(product.price * quantity)}</div>
        {quantity > 1 && <div className="text-[11px] text-slate-500">{formatVND(product.price)} / sản phẩm</div>}
      </div>
    </li>
  );
}
