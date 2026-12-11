'use client';

import React, { useState } from 'react';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { ProductImage } from '@/components/ui/ProductImage';
import { coreApi } from '@/lib/core-api';
import { notify, promptDialog } from '@/lib/notify';
import type { ModerationEntry } from '@/utils/moderation';
import { formatEventTime } from '@/utils/order-ops';

const imagesOf = (entry: ModerationEntry) => [...new Set(entry.kind === 'product' ? [entry.product.image, ...(entry.product.gallery ?? [])] : entry.review.images)]
  .filter((url): url is string => !!url);

/** Nội dung (sản phẩm, đánh giá) bị bộ kiểm tra tự động gắn cờ, chờ quản trị viên quyết định. */
export function ModerationPanel({ entries, ready, refresh }: { entries: ModerationEntry[]; ready: boolean; refresh: () => Promise<void> }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!ready) return <ContentLoading />;

  const decide = async (entry: ModerationEntry, approve: boolean) => {
    let reason: string | null = null;
    if (!approve) {
      reason = await promptDialog({
        title: 'Từ chối nội dung', label: 'Lý do (người gửi sẽ thấy)', required: true, maxLength: 500, confirmLabel: 'Từ chối', danger: true,
      });
      if (reason === null) return;
    }
    setBusyId(entry.id);
    try {
      await coreApi(`/admin/moderation/${encodeURIComponent(entry.id)}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: reason ? { reason } : {} });
      notify.success(approve ? 'Đã duyệt, nội dung được hiển thị.' : 'Đã từ chối nội dung.');
      await refresh().catch(() => {});
    } catch (error) {
      notify.error(error, 'Không xử lý được nội dung này.');
    } finally {
      setBusyId(null);
    }
  };

  if (entries.length === 0) return <p className="p-8 text-center text-slate-500">Chưa có nội dung nào bị gắn cờ.</p>;
  return (
    <ul className="space-y-3">
      {entries.map(entry => (
        <li key={entry.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
          <p className="font-bold text-sm">{entry.kind === 'product' ? entry.product.title : `Đánh giá của ${entry.review.userName}`}</p>
          <p className="whitespace-pre-wrap break-words text-slate-700">
            {entry.kind === 'product'
              ? [entry.product.fullDescription, ...(entry.product.bulletPoints ?? [])].filter(Boolean).join('\n')
              : entry.review.comment}
          </p>
          {imagesOf(entry).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {imagesOf(entry).map(url => (
                <span key={url} className="relative h-20 w-20 rounded-lg overflow-hidden border border-slate-200"><ProductImage src={url} alt="Ảnh cần duyệt" sizes="80px" /></span>
              ))}
            </div>
          )}
          <p className="text-slate-500">
            Lý do gắn cờ: {entry.categories.join(', ') || 'cần xem xét'}
            {entry.submittedByName && ` · gửi bởi ${entry.submittedByName}`} · {formatEventTime(entry.submittedAt)}
          </p>
          {entry.status === 'pending' ? (
            <div className="flex gap-2">
              <button type="button" disabled={busyId === entry.id} onClick={() => void decide(entry, true)} className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">Duyệt</button>
              <button type="button" disabled={busyId === entry.id} onClick={() => void decide(entry, false)} className="px-4 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer disabled:opacity-60">Từ chối</button>
            </div>
          ) : (
            <p className="font-semibold text-slate-600">
              {entry.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối'}{entry.decidedBy && ` bởi ${entry.decidedBy}`} {formatEventTime(entry.decidedAt)}
              {entry.reason && ` · ${entry.reason}`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
