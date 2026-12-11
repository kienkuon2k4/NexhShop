'use client';

import React from 'react';
import { Heart } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import type { Product } from '@/types';

/** Nút trái tim: lưu hoặc bỏ lưu sản phẩm yêu thích. `label`: hiện kèm chữ. */
export function WishlistButton({ product, className = '', label = false }: { product: Product; className?: string; label?: boolean }) {
  const { wishlist } = useMarketplace();
  const saved = wishlist.has(product.id);
  const text = saved ? 'Đã yêu thích' : 'Yêu thích';
  return (
    <button
      type="button"
      onClick={() => wishlist.toggle(product)}
      aria-pressed={saved}
      aria-label={saved ? `Bỏ "${product.title}" khỏi yêu thích` : `Lưu "${product.title}" vào yêu thích`}
      title={saved ? 'Bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}
      className={`flex items-center justify-center gap-1.5 cursor-pointer transition ${
        label ? 'px-3 py-2 rounded-xl border border-slate-200 hover:border-rose-300 bg-white text-slate-700 font-bold'
          : 'w-7 h-7 rounded-full bg-white/90 hover:bg-white shadow-xs'
      } ${className}`}
    >
      <Heart className={`w-4 h-4 ${saved ? 'fill-rose-500 text-rose-500' : 'text-slate-500'}`} />
      {label && <span>{text}</span>}
    </button>
  );
}
