'use client';

import React, { useState } from 'react';
import type { FlashSaleRequestDto, FlashSaleStatus } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { ProductImage } from '@/components/ui/ProductImage';
import { coreApi, formatDate } from '@/lib/core-api';
import { confirmDialog, notify, promptDialog } from '@/lib/notify';
import { formatVND, shorten } from '@/utils/format';
import { FLASH_SALE_STATUS } from '@/utils/flash-sale-status';

type Filter = 'ALL' | FlashSaleStatus;
const FILTERS: Filter[] = ['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'ENDED'];

/** Đăng ký flash sale của các shop: duyệt thì sản phẩm chạy giá flash sale ngay. */
export function FlashSalesTab({ requests, ready, refresh }: { requests: FlashSaleRequestDto[]; ready: boolean; refresh: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!ready) return <ContentLoading />;

  const run = async (request: FlashSaleRequestDto, action: 'approve' | 'reject' | 'end') => {
    const name = `"${shorten(request.productTitle)}"`;
    let body: { reason?: string } | undefined;
    if (action === 'reject') {
      const reason = await promptDialog({ title: `Từ chối flash sale ${name}?`, label: 'Lý do (shop sẽ thấy)', maxLength: 300, confirmLabel: 'Từ chối', danger: true });
      if (reason === null) return;
      body = reason ? { reason } : {};
    }
    if (action === 'end' && !await confirmDialog({
      title: `Dừng flash sale ${name}?`, message: 'Sản phẩm trở về giá thường ngay.', confirmLabel: 'Dừng flash sale', cancelLabel: 'Để chạy tiếp', danger: true,
    })) return;
    setBusyId(request.id);
    try {
      await coreApi(`/admin/flash-sales/${encodeURIComponent(request.id)}/${action}`, { method: 'POST', body });
      notify.success({ approve: `Đã duyệt flash sale ${name}.`, reject: `Đã từ chối flash sale ${name}.`, end: `Đã dừng flash sale ${name}.` }[action]);
      await refresh().catch(() => {});
    } catch (error) {
      notify.error(error, 'Không xử lý được đăng ký flash sale.');
    } finally {
      setBusyId(null);
    }
  };

  const shown = filter === 'ALL' ? requests : requests.filter(request => request.status === filter);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Trạng thái flash sale">
        {FILTERS.map(id => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
            className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${filter === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {id === 'ALL' ? `Tất cả (${requests.length})` : `${FLASH_SALE_STATUS[id].label} (${requests.filter(request => request.status === id).length})`}
          </button>
        ))}
      </div>
      {shown.length === 0 ? <p className="p-8 text-center text-slate-500">Không có đăng ký nào.</p> : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
          {shown.map(request => (
            <li key={request.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative"><ProductImage src={request.productImage ?? undefined} alt="" sizes="44px" /></span>
                <div className="min-w-0">
                  <p className="font-bold truncate max-w-md">{request.productTitle}</p>
                  <p className="text-slate-500">{request.shopName} · {request.slotName} · {formatDate(request.createdAt)}</p>
                  {request.rejectReason && <p className="text-rose-700 font-semibold">Lý do từ chối: {request.rejectReason}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-right">
                  <p><strong className="text-rose-700">{formatVND(request.flashPrice)}</strong> <span className="text-slate-500 line-through">{formatVND(request.originalPrice)}</span> -{request.discountPercent}%</p>
                  <p className="text-slate-500">Đã bán {request.soldCount}/{request.quantityCommitted} suất</p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${FLASH_SALE_STATUS[request.status].className}`}>{FLASH_SALE_STATUS[request.status].label}</span>
                {request.status === 'PENDING' && (
                  <>
                    <button type="button" disabled={busyId === request.id} onClick={() => void run(request, 'approve')} className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">Duyệt</button>
                    <button type="button" disabled={busyId === request.id} onClick={() => void run(request, 'reject')} className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold cursor-pointer disabled:opacity-60">Từ chối</button>
                  </>
                )}
                {request.status === 'APPROVED' && (
                  <button type="button" disabled={busyId === request.id} onClick={() => void run(request, 'end')} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer disabled:opacity-60">Dừng</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
