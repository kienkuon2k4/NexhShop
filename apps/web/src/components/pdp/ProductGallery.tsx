'use client';

import React, { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { ProductImage } from '@/components/ui/ProductImage';
import type { Product } from '@/types';

/** Ảnh lớn và các ảnh nhỏ để chuyển góc nhìn. */
export function ProductGallery({ product, percentOff }: { product: Product; percentOff: number | null }) {
  const images = product.gallery?.length ? product.gallery : product.image ? [product.image] : [];
  const [chosen, setChosen] = useState<string | undefined>(images[0]);
  // Người bán vừa đổi ảnh: ảnh đang xem không còn thì về ảnh đầu.
  const active = chosen && images.includes(chosen) ? chosen : images[0];

  return (
    <div className="flex flex-col gap-3">
      <div className="w-full h-80 md:h-[430px] bg-slate-50 border border-slate-200 rounded-2xl relative overflow-hidden group">
        <ProductImage
          src={active}
          alt={product.title}
          sizes="(min-width: 1024px) 600px, 100vw"
          category={product.category}
          eager
          className="group-hover:scale-105 transition duration-300"
        />
        {percentOff && (
          <span className="absolute top-3 left-3 bg-rose-600 text-white text-[11px] font-black px-2.5 py-1 rounded-lg shadow-sm">Giảm {percentOff}%</span>
        )}
        {product.isMall && (
          <span className="absolute top-3 right-3 bg-rose-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded shadow-sm flex items-center gap-1">
            <BadgeCheck className="w-3.5 h-3.5" /> Chính Hãng
          </span>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {images.map((image, index) => (
            <button
              key={image}
              type="button"
              onClick={() => setChosen(image)}
              aria-label={`Xem ảnh ${index + 1}`}
              aria-pressed={active === image}
              className={`relative w-16 h-16 rounded-xl border-2 overflow-hidden shrink-0 transition cursor-pointer bg-slate-100 ${
                active === image ? 'border-amber-500 ring-2 ring-amber-400/30' : 'border-slate-200 hover:border-slate-400'
              }`}
            >
              <ProductImage src={image} alt="" sizes="64px" category={product.category} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
