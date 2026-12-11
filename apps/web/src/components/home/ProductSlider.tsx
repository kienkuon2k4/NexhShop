'use client';

import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard } from '@/components/catalog/ProductCard';
import type { Product } from '@/types';

/** Băng chuyền sản phẩm cuộn ngang. */
export function ProductSlider({ title, products }: { title: string; products: Product[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  if (!products.length) return null;

  const scroll = (direction: -1 | 1) => {
    const element = scrollRef.current;
    element?.scrollBy({ left: direction * element.clientWidth * 0.75, behavior: 'smooth' });
  };

  return (
    <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
        <h2 className="text-sm sm:text-base font-black text-slate-900">{title}</h2>
        <div className="flex items-center gap-1.5">
          {([[-1, 'Xem sản phẩm trước', ChevronLeft], [1, 'Xem sản phẩm sau', ChevronRight]] as const).map(([direction, label, Icon]) => (
            <button
              key={label}
              type="button"
              onClick={() => scroll(direction)}
              aria-label={label}
              className="w-8 h-8 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-100 transition cursor-pointer"
            >
              <Icon className="w-4 h-4 text-slate-600" />
            </button>
          ))}
        </div>
      </div>
      <div ref={scrollRef} className="flex gap-4 overflow-x-auto pb-3 custom-scroll">
        {products.map(product => (
          <ProductCard key={product.id} product={product} sizes="210px" className="min-w-[210px] max-w-[210px]" />
        ))}
      </div>
    </section>
  );
}
