'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, Star, Store } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { ProductImage } from '@/components/ui/ProductImage';

export function Stars({ rating, className = 'w-3.5 h-3.5' }: { rating: number; className?: string }) {
  return (
    <div role="img" aria-label={`${rating} trên 5 sao`} className="flex items-center">
      {[1, 2, 3, 4, 5].map(star => (
        <Star key={star} className={`${className} ${star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
      ))}
    </div>
  );
}

/** Ảnh của một đánh giá; bấm để xem to. */
export function ReviewImages({ images = [], userName }: { images?: string[]; userName: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const step = (delta: number) => setOpen(index => ((index ?? 0) + delta + images.length) % images.length);
  const arrow = 'absolute top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow flex items-center justify-center cursor-pointer';
  return (
    <>
      <ul className="flex flex-wrap gap-2" data-testid="review-images">
        {images.map((image, index) => (
          <li key={image}>
            <button type="button" onClick={() => setOpen(index)} aria-label={`Xem ảnh ${index + 1} của ${userName}`}
              className="relative block w-18 h-18 rounded-lg overflow-hidden border border-slate-200 bg-white hover:border-amber-400 cursor-pointer">
              <ProductImage src={image} alt="" sizes="72px" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <Modal title={`Ảnh của ${userName} (${open + 1}/${images.length})`} icon={<ImageIcon className="w-4 h-4 text-amber-400" />} onClose={() => setOpen(null)} className="max-w-2xl" closeOnOutsideClick>
          <div className="relative w-full h-[60vh] rounded-xl overflow-hidden bg-slate-100">
            <ProductImage src={images[open]} alt={`Ảnh ${open + 1} của ${userName}`} sizes="(min-width: 700px) 640px, 100vw" className="object-contain!" />
            {images.length > 1 && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label="Ảnh trước" className={`${arrow} left-2`}><ChevronLeft className="w-5 h-5" /></button>
                <button type="button" onClick={() => step(1)} aria-label="Ảnh sau" className={`${arrow} right-2`}><ChevronRight className="w-5 h-5" /></button>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Câu trả lời của shop dưới một đánh giá. */
export function ShopReply({ shopName, content, at }: { shopName: string; content: string; at: string }) {
  return (
    <div className="ml-3 pl-3 border-l-2 border-amber-300 space-y-0.5" data-testid="shop-reply">
      <p className="flex flex-wrap items-center gap-x-2 font-bold text-slate-900">
        <span className="flex items-center gap-1"><Store className="w-3.5 h-3.5 text-amber-600" /> {shopName} trả lời</span>
        <span className="font-normal text-[10px] text-slate-500">{at}</span>
      </p>
      <p className="text-slate-700 whitespace-pre-line break-words">{content}</p>
    </div>
  );
}
