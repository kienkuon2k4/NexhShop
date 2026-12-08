'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, ShoppingCart } from 'lucide-react';
import { effectiveUnitPrice } from '@nextshop/contracts';
import type { Product } from '@/types';
import { routes } from '@/components/marketplace/routes';
import { thumbnailUrl } from '@/lib/thumbnail';
import { suggestCompanions } from '@/utils/companions';
import { formatVND } from '@/utils/format';

/** "Thường mua cùng": gợi ý từ danh mục thật, tổng tiền là giá thật (không có giảm giá combo giả). */
export function CompanionsPanel({ product, catalog, onAddToCart }: {
  product: Product;
  catalog: Product[];
  onAddToCart: (product: Product, quantity?: number) => void;
}) {
  const companions = useMemo(() => suggestCompanions(product, catalog, 2), [product, catalog]);
  // Lưu các món bị bỏ chọn (mặc định chọn tất cả, kể cả gợi ý mới khi danh mục tải lại).
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set());
  const [added, setAdded] = useState(false);

  if (!companions.length) return null;

  const items = [product, ...companions];
  const selected = items.filter(item => item.id === product.id || !unchecked.has(item.id));
  const total = selected.reduce((sum, item) => sum + effectiveUnitPrice(item), 0);
  const toggle = (id: string) => setUnchecked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const addAll = () => {
    selected.forEach(item => onAddToCart(item, 1));
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
      <h3 className="font-bold text-slate-900">Thường được mua cùng</h3>
      <ul className="space-y-2">
        {items.map(item => {
          const isMain = item.id === product.id;
          const checked = isMain || !unchecked.has(item.id);
          return (
            <li key={item.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
              <input
                type="checkbox"
                checked={checked}
                disabled={isMain}
                onChange={() => toggle(item.id)}
                className="w-4 h-4 accent-amber-500 cursor-pointer disabled:cursor-default"
                aria-label={`Chọn ${item.title}`}
              />
              {item.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbnailUrl(item.image)} alt={item.title} className="w-12 h-12 rounded-lg object-cover shrink-0" />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-white flex items-center justify-center text-2xl shrink-0">{item.icon}</div>
              )}
              <div className="flex-1 min-w-0">
                {isMain ? (
                  <div className="font-bold text-slate-900 truncate">Sản phẩm này: {item.title}</div>
                ) : (
                  <Link href={routes.product(item.slug)} className="font-bold text-slate-900 truncate block hover:text-amber-700">
                    {item.title}
                  </Link>
                )}
                <div className="text-rose-700 font-bold mt-0.5">{formatVND(effectiveUnitPrice(item))}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
        <div>
          <span className="text-slate-400 block text-[10px]">Tổng {selected.length} sản phẩm:</span>
          <strong className="text-rose-700 text-base">{formatVND(total)}</strong>
        </div>
        <button
          onClick={addAll}
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer shadow-xs transition flex items-center gap-1.5"
        >
          {added ? <Check className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4" />}
          <span>{added ? 'Đã thêm' : `Thêm ${selected.length} vào giỏ`}</span>
        </button>
      </div>
    </div>
  );
}
