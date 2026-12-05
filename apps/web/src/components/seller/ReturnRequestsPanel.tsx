'use client';

import React, { useState } from 'react';
import { RotateCcw, Check, X } from 'lucide-react';
import { formatEventTime, type ReturnRequest, type ReturnStatus } from '@/utils/order-ops';
import { formatVND } from '@/utils/format';

const STATUS: Record<ReturnStatus, { label: string; cls: string }> = {
  REQUESTED: { label: 'Chờ shop xử lý', cls: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: 'Đã duyệt & hoàn kho', cls: 'bg-emerald-100 text-emerald-800' },
  REJECTED: { label: 'Đã từ chối', cls: 'bg-rose-100 text-rose-800' },
};

/** Yêu cầu trả hàng của các đơn thuộc shop. Duyệt thì server hoàn tiền và nhập lại kho. */
export const ReturnRequestsPanel: React.FC<{
  returns: ReturnRequest[];
  onResolve: (returnId: string, approve: boolean, sellerNote?: string) => Promise<void>;
}> = ({ returns: allReturns, onResolve }) => {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const returns = [...allReturns]
    .sort((a, b) => (a.status === 'REQUESTED' ? 0 : 1) - (b.status === 'REQUESTED' ? 0 : 1) || b.requestedAt.localeCompare(a.requestedAt));
  const pending = returns.filter(r => r.status === 'REQUESTED').length;

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    try {
      await onResolve(id, approve, notes[id]?.trim() || undefined);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Không xử lý được yêu cầu. Vui lòng thử lại.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4" data-testid="return-requests-panel">
      <div className="flex items-center justify-between">
        <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-amber-600" />
          <span>Yêu Cầu Đổi Trả</span>
        </h3>
        <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full">{pending} chờ xử lý</span>
      </div>

      {returns.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có yêu cầu trả hàng nào cho sản phẩm của shop.</p>
      ) : (
        <div className="space-y-3">
          {returns.map(r => (
            <div key={r.id} className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-slate-900">
                  Đơn #{r.orderNumber} <span className="font-medium text-slate-500">&bull; {r.customerName} &bull; {formatEventTime(r.requestedAt)}</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              </div>
              <ul className="text-slate-700 space-y-0.5">
                {r.items.map(i => (
                  <li key={i.productId}>
                    • {i.title} <strong>x{i.quantity}</strong>
                  </li>
                ))}
              </ul>
              <div className="text-slate-600">
                Lý do: <strong className="text-slate-900">{r.reason}</strong>
                {r.note && <> — <em>{r.note}</em></>}
              </div>
              <div className="font-bold text-slate-900">Hoàn tiền: <span className="text-rose-700">{formatVND(r.refundAmount)}</span></div>
              {r.status === 'REQUESTED' ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    value={notes[r.id] ?? ''}
                    onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))}
                    placeholder="Ghi chú cho người mua (không bắt buộc)"
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                  <button onClick={() => decide(r.id, true)} disabled={busy === r.id} className="disabled:opacity-60 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg flex items-center gap-1 cursor-pointer">
                    <Check className="w-3.5 h-3.5" /> Duyệt & hoàn kho
                  </button>
                  <button onClick={() => decide(r.id, false)} disabled={busy === r.id} className="disabled:opacity-60 px-3 py-1.5 border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold rounded-lg flex items-center gap-1 cursor-pointer">
                    <X className="w-3.5 h-3.5" /> Từ chối
                  </button>
                </div>
              ) : r.sellerNote ? (
                <div className="text-slate-500">Ghi chú của shop: {r.sellerNote}</div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
