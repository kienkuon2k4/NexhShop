'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { effectiveUnitPrice } from '@nextshop/contracts';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { defaultVariant, hasPriceRange, isAvailable } from '@/lib/product';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';

const mustChoose = (product: Product) => !!product.variants && !defaultVariant(product);

/**
 * "Thường mua cùng": gợi ý từ danh mục thật, tổng tiền là giá thật (không có giảm giá combo giả).
 * Sản phẩm gợi ý có nhiều phân loại thì phải mở trang của nó để chọn, nên không tính vào bộ.
 */
export function CompanionsPanel({ product, variant, companions, onMissingVariant }: {
  product: Product;
  /** Phân loại đã chọn của sản phẩm đang xem. */
  variant: string | undefined;
  companions: Product[];
  onMissingVariant: () => void;
}) {
  const { addToCart } = useMarketplace();
  // Lưu các món bị bỏ chọn (mặc định chọn tất cả).
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(() => new Set());
  if (!companions.length) return null;

  const selected = companions.filter(item => !mustChoose(item) && isAvailable(item) && !unchecked.has(item.id));
  const total = effectiveUnitPrice(product, variant) + selected.reduce((sum, item) => sum + effectiveUnitPrice(item), 0);
  const toggle = (id: string) => setUnchecked(previous => {
    const next = new Set(previous);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const addAll = () => {
    if (mustChoose(product) && !variant) return onMissingVariant();
    if (!addToCart(product, 1, variant)) return;
    selected.forEach(item => addToCart(item));
  };

  return (
    <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
      <h2 className="font-bold text-slate-900">Thường được mua cùng</h2>
      <ul className="space-y-2">
        <Row product={product} price={effectiveUnitPrice(product, variant)} note={variant} checked disabled />
        {companions.map(item => (
          <Row
            key={item.id}
            product={item}
            price={effectiveUnitPrice(item)}
            link
            checked={!unchecked.has(item.id) && !mustChoose(item)}
            disabled={mustChoose(item)}
            onToggle={() => toggle(item.id)}
          />
        ))}
      </ul>
      <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
        <div>
          <span className="text-slate-400 block text-[10px]">Tổng {selected.length + 1} sản phẩm:</span>
          <strong className="text-rose-700 text-base">{formatVND(total)}</strong>
        </div>
        <button
          type="button"
          onClick={addAll}
          disabled={!isAvailable(product)}
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer shadow-xs transition flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>Thêm {selected.length + 1} vào giỏ</span>
        </button>
      </div>
    </section>
  );
}

function Row({ product, price, note, link = false, checked, disabled, onToggle }: {
  product: Product;
  price: number;
  note?: string;
  link?: boolean;
  checked: boolean;
  disabled: boolean;
  onToggle?: () => void;
}) {
  const choose = link && mustChoose(product);
  return (
    <li className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        className="w-4 h-4 accent-amber-500 cursor-pointer disabled:cursor-default"
        aria-label={`Chọn ${product.title}`}
      />
      <span className="relative w-12 h-12 rounded-lg overflow-hidden bg-white shrink-0">
        <ProductImage src={product.image} alt="" sizes="48px" category={product.category} />
      </span>
      <div className="flex-1 min-w-0">
        {link ? (
          <Link href={routes.product(product.slug)} className="font-bold text-slate-900 truncate block hover:text-amber-700">{product.title}</Link>
        ) : (
          <div className="font-bold text-slate-900 truncate">Sản phẩm này{note && `: ${note}`}</div>
        )}
        <div className="text-rose-700 font-bold mt-0.5">
          {choose && hasPriceRange(product) && 'Từ '}{formatVND(price)}
          {choose && <Link href={routes.product(product.slug)} className="ml-2 text-[#007185] hover:underline font-semibold">Chọn phân loại</Link>}
        </div>
      </div>
    </li>
  );
}
