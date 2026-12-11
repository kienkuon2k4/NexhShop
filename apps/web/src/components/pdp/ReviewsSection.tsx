'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, MessageSquarePlus, ShieldAlert } from 'lucide-react';
import type { ReviewDto } from '@nextshop/contracts';
import { ReviewForm } from '@/components/reviews/ReviewForm';
import { ReviewImages, ShopReply, Stars } from '@/components/reviews/ReviewParts';
import { useAuth } from '@/context/AuthContext';
import { useCoreResource } from '@/lib/use-core-resource';
import type { Product, ProductReview } from '@/types';
import { toUiReview } from '@/utils/moderation';
import { filterReviews, type ReviewFilter } from '@/utils/reviews';

const FILTERS: { id: ReviewFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  ...(['5', '4', '3', '2', '1'] as const).map(id => ({ id, label: `${id} sao` })),
  { id: 'images', label: 'Có ảnh' },
];

/** Đánh giá của người mua và form viết đánh giá (chỉ người đã nhận hàng). */
export function ReviewsSection({ product }: { product: Product }) {
  const router = useRouter();
  const { currentUser, buyerOrders } = useAuth();
  const [writing, setWriting] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>('all');

  const { data: reviews, refresh } = useCoreResource<ProductReview[]>(
    `/catalog/products/${encodeURIComponent(product.id)}/reviews`,
    (data: { reviews: ReviewDto[] }) => data.reviews.map(toUiReview), [], 30_000);

  const received = buyerOrders.some(order =>
    order.status === 'DELIVERED' && order.items.some(item => item.product.id === product.id));
  const alreadyReviewed = !!currentUser && reviews.some(review => review.userId === currentUser.id);
  const canReview = received && !alreadyReviewed;

  const onSubmitted = () => {
    setWriting(false);
    void refresh().catch(() => {});
    // Điểm trung bình và số đánh giá ở đầu trang do server tính.
    router.refresh();
  };

  return (
    <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 flex-wrap gap-2">
        <h2 className="font-bold text-sm text-slate-900">Đánh Giá & Nhận Xét Từ Người Mua ({product.reviewsCount})</h2>
        {alreadyReviewed ? (
          <p className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
            <BadgeCheck className="w-4 h-4 text-emerald-600" /> Bạn đã đánh giá sản phẩm này
          </p>
        ) : !received ? (
          <p className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-medium">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" /> Chỉ khách hàng đã nhận sản phẩm mới gửi được đánh giá
          </p>
        ) : !writing && (
          <button
            type="button"
            onClick={() => setWriting(true)}
            className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" /> Viết đánh giá
          </button>
        )}
      </div>

      {writing && canReview && <ReviewForm productId={product.id} onSubmitted={onSubmitted} onCancel={() => setWriting(false)} />}

      <div className="flex items-center gap-6 p-4 rounded-xl bg-amber-50/50 border border-amber-200">
        <div>
          <div className="text-3xl font-black text-amber-600">
            {product.reviewsCount > 0 ? product.rating : '0.0'} <span className="text-base font-normal">trên 5</span>
          </div>
          <Stars rating={product.reviewsCount > 0 ? Math.round(product.rating) : 0} className="w-4 h-4 mt-1" />
        </div>
        <div className="text-slate-600 border-l border-amber-200 pl-6">
          <div><strong>{product.reviewsCount}</strong> lượt đánh giá</div>
          <div className="text-emerald-700 font-bold mt-1">Chỉ người đã nhận hàng mới đánh giá được</div>
        </div>
      </div>

      {reviews.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc đánh giá">
          {FILTERS.map(({ id, label }) => {
            const count = filterReviews(reviews, id).length;
            return (
              <button key={id} type="button" aria-pressed={filter === id} disabled={count === 0 && filter !== id} onClick={() => setFilter(id)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-default ${filter === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 enabled:hover:bg-slate-200'}`}>
                {label} ({count})
              </button>
            );
          })}
        </div>
      )}
      {reviews.length > 0 ? (
        <ul className="space-y-3">
          {filterReviews(reviews, filter).map(review => (
            <li key={review.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center font-bold text-[10px] shrink-0">
                    {review.userName.charAt(0).toUpperCase()}
                  </span>
                  <span className="font-bold text-slate-900 truncate">{review.userName}</span>
                  {review.isVerifiedBuyer && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold flex items-center gap-1 shrink-0">
                      <BadgeCheck className="w-3 h-3 text-emerald-600" /> Đã mua hàng
                    </span>
                  )}
                </div>
                <span className="text-slate-400 text-[10px] shrink-0">{review.createdAt}</span>
              </div>
              <Stars rating={review.rating} className="w-3.5 h-3.5" />
              <p className="text-slate-700 whitespace-pre-line leading-relaxed break-words">{review.comment}</p>
              <ReviewImages images={review.images} userName={review.userName} />
              {review.reply && <ShopReply shopName={product.shopName || 'Shop'} content={review.reply.content} at={review.reply.at} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-8 text-center bg-slate-50/60 rounded-xl border border-dashed border-slate-200 text-slate-500">
          Chưa có người mua nào đánh giá sản phẩm này.
        </p>
      )}
    </section>
  );
}
