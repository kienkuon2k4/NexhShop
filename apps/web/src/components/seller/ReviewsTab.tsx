'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Star } from 'lucide-react';
import type { SellerReviewDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { ReviewImages, ShopReply, Stars } from '@/components/reviews/ReviewParts';
import { ProductImage } from '@/components/ui/ProductImage';
import { inputClass } from '@/components/ui/Field';
import { coreApi } from '@/lib/core-api';
import { confirmDialog, notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import { formatEventTime } from '@/utils/order-ops';
import { filterReviews, type ReviewFilter } from '@/utils/reviews';

const FILTERS: { id: ReviewFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unreplied', label: 'Chưa trả lời' },
  { id: 'low', label: '1-3 sao' },
  { id: 'images', label: 'Có ảnh' },
];

/** Đánh giá của người mua về các sản phẩm của shop, kèm ô trả lời. */
export function ReviewsTab({ shopName }: { shopName: string }) {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const { data: reviews, ready, error, refresh } = useCoreResource<SellerReviewDto[]>(
    '/seller/reviews', (data: { reviews: SellerReviewDto[] }) => data.reviews, [], 30_000);

  if (!ready) return error ? <p role="alert" className="text-rose-700 font-bold">{error.message}</p> : <ContentLoading label="Đang tải đánh giá..." />;
  const shown = filterReviews(reviews, filter);

  return (
    <div className="space-y-4">
      <h2 className="font-black text-base">Đánh giá của người mua</h2>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Lọc đánh giá">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
            className={`rounded-lg px-3 py-1.5 font-bold cursor-pointer shrink-0 ${filter === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {label} ({filterReviews(reviews, id).length})
          </button>
        ))}
      </div>
      {shown.length === 0 && (
        <p className="p-10 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
          <Star className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          {reviews.length ? 'Không có đánh giá nào khớp.' : 'Shop chưa có đánh giá nào.'}
        </p>
      )}
      <ul className="space-y-3">
        {shown.map(review => <ReviewRow key={review.id} review={review} shopName={shopName} refresh={refresh} />)}
      </ul>
    </div>
  );
}

function ReviewRow({ review, shopName, refresh }: { review: SellerReviewDto; shopName: string; refresh: () => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { product, reply } = review;

  const send = async (method: 'PUT' | 'DELETE', done: string, content?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await coreApi(`/seller/reviews/${encodeURIComponent(review.id)}/reply`, { method, ...(content ? { body: { content } } : {}) });
      await refresh().catch(() => {});
      setDraft(null);
      notify.success(done);
    } catch (error) {
      notify.error(error, 'Không lưu được câu trả lời. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: 'Xóa câu trả lời?', message: 'Người mua sẽ không còn thấy câu trả lời này.', confirmLabel: 'Xóa', cancelLabel: 'Giữ lại', danger: true });
    if (ok) await send('DELETE', 'Đã xóa câu trả lời.');
  };

  return (
    <li className="p-4 rounded-xl border border-slate-200 space-y-2.5" data-testid="seller-review">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative"><ProductImage src={product.image ?? undefined} alt="" sizes="36px" /></span>
        {product.slug
          ? <Link href={`${routes.product(product.slug)}#danh-gia`} className="font-bold text-slate-900 truncate hover:underline">{product.title}</Link>
          : <span className="font-bold text-slate-900 truncate">{product.title}</span>}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
        <Stars rating={review.rating} /> <strong className="text-slate-800">{review.userName}</strong> {formatEventTime(review.createdAt)}
      </p>
      <p className="text-slate-700 whitespace-pre-line break-words">{review.comment}</p>
      <ReviewImages images={review.images} userName={review.userName} />
      {reply && draft === null && <ShopReply shopName={shopName} content={reply.content} at={formatEventTime(reply.at)} />}
      {draft === null ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDraft(reply?.content ?? '')} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" /> {reply ? 'Sửa trả lời' : 'Trả lời'}
          </button>
          {reply && <button type="button" onClick={() => void remove()} disabled={busy} className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer disabled:opacity-60">Xóa trả lời</button>}
        </div>
      ) : (
        <form onSubmit={event => { event.preventDefault(); void send('PUT', 'Đã đăng câu trả lời.', draft.trim()); }} className="space-y-2">
          <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} required minLength={2} maxLength={1000} autoFocus
            aria-label={`Trả lời đánh giá của ${review.userName}`} placeholder="Cảm ơn hoặc giải đáp cho người mua. Mọi người đều đọc được." className={inputClass} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDraft(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer">Hủy</button>
            <button type="submit" disabled={busy || draft.trim().length < 2} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 font-bold cursor-pointer disabled:opacity-60">Đăng trả lời</button>
          </div>
        </form>
      )}
    </li>
  );
}
