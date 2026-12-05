import type { Product, ProductReview } from '@/types';

export type ModerationEntry = {
  id: string;
  categories: string[];
  submittedAt: string;
  submittedByName?: string;
  decidedAt?: string;
  decidedBy?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
} & (
  { kind: 'product'; action: 'create' | 'edit'; product: Product; submittedBySellerId?: string } |
  { kind: 'review'; productId: string; review: ProductReview }
);

export function ModerationPanel({ entries, onDecision }: {
  entries: ModerationEntry[];
  onDecision: (entry: ModerationEntry, approve: boolean, reason: string) => void;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">Kiểm duyệt nội dung</h2>
      {entries.length === 0 && <p className="text-slate-500">Chưa có nội dung bị gắn cờ.</p>}
      {entries.map(entry => (
        <article key={entry.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <p className="font-bold">
            {entry.kind === 'product' ? entry.product.title : `Đánh giá của ${entry.review.userName}`}
          </p>
          <p className="whitespace-pre-wrap break-words text-sm">
            {entry.kind === 'product'
              ? [entry.product.fullDescription, ...(entry.product.bulletPoints ?? [])].filter(Boolean).join('\n')
              : entry.review.comment}
          </p>
          {entry.kind === 'product' && (
            <div className="flex flex-wrap gap-2">
              {[...new Set([entry.product.image, ...(entry.product.gallery ?? [])])].filter(Boolean).map(url => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={url} src={url} alt="Ảnh sản phẩm cần duyệt" className="h-20 w-20 rounded object-cover" referrerPolicy="no-referrer" />
              ))}
            </div>
          )}
          <p className="text-sm text-slate-600">
            AI gắn cờ · {entry.categories.join(', ') || 'Cần xem xét'}
            {entry.submittedByName && ` · Gửi bởi ${entry.submittedByName}`}
            {' · '}{new Date(entry.submittedAt).toLocaleString('vi-VN')}
          </p>
          {entry.status === 'pending' ? (
            <form className="flex flex-wrap gap-2" onSubmit={event => {
              event.preventDefault();
              const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
              const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              const approve = submitter?.value === 'approve';
              if (!approve && !reason) {
                alert('Vui lòng nhập lý do từ chối.');
                return;
              }
              if (submitter) onDecision(entry, approve, reason);
            }}>
              <input name="reason" maxLength={500} placeholder="Lý do quyết định" className="rounded border px-2 py-1" />
              <button type="submit" value="approve" className="rounded bg-emerald-700 px-3 py-1 text-white">Duyệt</button>
              <button type="submit" value="reject" className="rounded bg-rose-700 px-3 py-1 text-white">Từ chối</button>
            </form>
          ) : (
            <p className="text-sm">
              {entry.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối'} · {entry.decidedBy} ·{' '}
              {entry.decidedAt && new Date(entry.decidedAt).toLocaleString('vi-VN')}
              {entry.reason && ` · ${entry.reason}`}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
