'use client';

import React, { useState } from 'react';
import { ImagePlus, Send, Star, X } from 'lucide-react';
import { MAX_REVIEW_IMAGES, MEDIA_CONTENT_TYPES } from '@nextshop/contracts';
import { ProductImage } from '@/components/ui/ProductImage';
import { useAuth } from '@/context/AuthContext';
import { uploadImage } from '@/lib/media';
import { notify } from '@/lib/notify';
import { submitReview } from '@/lib/reviews';

const RATING_LABELS = ['', 'Rất tệ', 'Không hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'];

/** Form viết đánh giá; gửi xong tự báo kết quả rồi gọi `onSubmitted`. */
export function ReviewForm({ productId, onSubmitted, onCancel }: { productId: string; onSubmitted: () => void; onCancel: () => void }) {
  const { currentUser } = useAuth();
  const [rating, setRating] = useState(5);
  const [name, setName] = useState(currentUser?.name ?? '');
  const [comment, setComment] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const room = MAX_REVIEW_IMAGES - images.length - uploading;

  const addImages = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > room) notify.info(`Mỗi đánh giá tối đa ${MAX_REVIEW_IMAGES} ảnh.`);
    const accepted = files.slice(0, Math.max(0, room));
    setUploading(count => count + accepted.length);
    for (const file of accepted) {
      uploadImage(file)
        .then(image => setImages(current => [...current, image.url]))
        .catch(error => notify.error(error, 'Không tải được ảnh. Vui lòng thử lại.'))
        .finally(() => setUploading(count => count - 1));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || uploading || !comment.trim()) return;
    setBusy(true);
    try {
      const result = await submitReview(productId, { rating, comment: comment.trim(), reviewerName: name.trim() || undefined, images });
      notify.success(result === 'pending' ? 'Đã gửi. Đánh giá đang chờ quản trị viên duyệt.' : 'Đã đăng đánh giá. Cảm ơn bạn!');
      onSubmitted();
    } catch (error) {
      notify.error(error, 'Không gửi được đánh giá.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
      <h3 className="font-extrabold text-slate-900">Đánh giá của bạn</h3>
      <fieldset className="flex items-center gap-2 flex-wrap">
        <legend className="sr-only">Mức độ hài lòng</legend>
        {[1, 2, 3, 4, 5].map(star => (
          <button key={star} type="button" onClick={() => setRating(star)} aria-label={`${star} sao`} aria-pressed={star === rating}
            className="cursor-pointer transition hover:scale-125 p-0.5">
            <Star className={`w-5 h-5 ${star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
          </button>
        ))}
        <span className="font-extrabold text-amber-800">{rating}/5 ({RATING_LABELS[rating]})</span>
      </fieldset>
      <input
        type="text"
        value={name}
        onChange={event => setName(event.target.value)}
        maxLength={60}
        placeholder="Tên hiển thị của bạn"
        aria-label="Tên hiển thị"
        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-amber-400"
      />
      <textarea
        rows={3}
        value={comment}
        onChange={event => setComment(event.target.value)}
        required
        minLength={5}
        maxLength={1000}
        placeholder="Chia sẻ cảm nhận về chất lượng sản phẩm, đóng gói, thời gian giao..."
        aria-label="Nội dung đánh giá"
        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-amber-400"
      />
      <div className="flex flex-wrap items-center gap-2">
        {images.map((image, index) => (
          <span key={image} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-white">
            <ProductImage src={image} alt={`Ảnh đánh giá ${index + 1}`} sizes="64px" />
            <button type="button" onClick={() => setImages(current => current.filter(item => item !== image))} aria-label={`Bỏ ảnh ${index + 1}`}
              className="absolute top-0.5 right-0.5 p-1 rounded-full bg-white/90 hover:bg-rose-600 hover:text-white shadow cursor-pointer">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <label className={`flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-dashed border-slate-300 text-slate-700 font-bold focus-within:border-amber-400 ${room > 0 ? 'hover:bg-slate-50 cursor-pointer' : 'opacity-50'}`}>
          <ImagePlus className="w-4 h-4 text-amber-600" />
          <span role="status">{uploading > 0 ? `Đang tải ${uploading} ảnh...` : `Thêm ảnh (${images.length}/${MAX_REVIEW_IMAGES})`}</span>
          <input type="file" accept={MEDIA_CONTENT_TYPES.join(',')} multiple disabled={room <= 0} onChange={addImages} className="sr-only" />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold transition cursor-pointer">
          Đóng
        </button>
        <button
          type="submit"
          disabled={busy || uploading > 0 || !comment.trim()}
          className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
        >
          <Send className="w-3.5 h-3.5" /> {busy ? 'Đang gửi...' : 'Gửi đánh giá'}
        </button>
      </div>
    </form>
  );
}
