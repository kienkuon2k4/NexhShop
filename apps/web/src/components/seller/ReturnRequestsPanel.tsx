'use client';

import React, { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatVND } from '@/utils/format';
import { formatEventTime, type ReturnRequest, type ReturnStatus } from '@/utils/order-ops';

const STATUS: Record<ReturnStatus, { label: string; className: string }> = {
  REQUESTED: { label: 'Chờ shop xử lý', className: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: 'Đã duyệt, nhập lại kho', className: 'bg-emerald-100 text-emerald-800' },
  REJECTED: { label: 'Đã từ chối', className: 'bg-rose-100 text-rose-800' },
};

type Resolve = (returnId: string, approve: boolean, sellerNote?: string) => Promise<void>;

/** Yêu cầu trả hàng của các đơn thuộc shop: yêu cầu đang chờ hiện sẵn, yêu cầu đã xử lý gấp lại. */
export function ReturnRequestsPanel({ returns, onResolve }: { returns: ReturnRequest[]; onResolve: Resolve }) {
  if (!returns.length) return null;
  const newestFirst = [...returns].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const waiting = newestFirst.filter(item => item.status === 'REQUESTED');
  const resolved = newestFirst.filter(item => item.status !== 'REQUESTED');

  return (
    <section className={`rounded-2xl border p-4 space-y-3 ${waiting.length ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200'}`} data-testid="return-requests-panel">
      <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
        <RotateCcw className="w-4 h-4 text-amber-600" /> Yêu cầu trả hàng ({waiting.length} chờ xử lý)
      </h3>
      {waiting.map(item => <ReturnCard key={item.id} request={item} onResolve={onResolve} />)}
      {resolved.length > 0 && (
        <details>
          <summary className="cursor-pointer font-bold text-slate-600 hover:text-slate-900">Đã xử lý ({resolved.length})</summary>
          <div className="space-y-3 mt-3">
            {resolved.map(item => <ReturnCard key={item.id} request={item} onResolve={onResolve} />)}
          </div>
        </details>
      )}
    </section>
  );
}

function ReturnCard({ request, onResolve }: { request: ReturnRequest; onResolve: Resolve }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const status = STATUS[request.status];

  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      await onResolve(request.id, approve, note.trim() || undefined);
      notify.success(approve ? 'Đã duyệt trả hàng, hàng được nhập lại kho.' : 'Đã từ chối yêu cầu trả hàng.');
    } catch (error) {
      notify.error(error, 'Không xử lý được yêu cầu. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <article className="border border-slate-200 bg-white rounded-xl p-3.5 space-y-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-extrabold text-slate-900">
          Đơn {request.orderNumber} <span className="font-medium text-slate-500">· {request.customerName} · {formatEventTime(request.requestedAt)}</span>
        </span>
        <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${status.className}`}>{status.label}</span>
      </header>
      <ul className="text-slate-700 list-disc pl-4">
        {request.items.map(item => (
          <li key={`${item.productId}|${item.variant ?? ''}`}>
            {item.title}{item.variant && ` (${item.variant})`} <strong>x{item.quantity}</strong>
          </li>
        ))}
      </ul>
      <p className="text-slate-600">
        Lý do: <strong className="text-slate-900">{request.reason}</strong>{request.note && ` — ${request.note}`}
      </p>
      <p className="font-bold text-slate-900">Hoàn tiền: <span className="text-rose-700">{formatVND(request.refundAmount)}</span>{request.status === 'APPROVED' && (request.refundedAt ? ' (sàn đã hoàn cho người mua)' : ' (chờ sàn hoàn cho người mua)')}</p>
      {request.status === 'REQUESTED' && (
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            value={note}
            onChange={event => setNote(event.target.value)}
            maxLength={500}
            placeholder="Ghi chú cho người mua (không bắt buộc)"
            aria-label="Ghi chú cho người mua"
            className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
          />
          <button type="button" onClick={() => void decide(true)} disabled={busy} className="disabled:opacity-60 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg flex items-center justify-center gap-1 cursor-pointer">
            <Check className="w-3.5 h-3.5" /> Duyệt trả hàng
          </button>
          <button type="button" onClick={() => void decide(false)} disabled={busy} className="disabled:opacity-60 px-3 py-1.5 border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold rounded-lg flex items-center justify-center gap-1 cursor-pointer">
            <X className="w-3.5 h-3.5" /> Từ chối
          </button>
        </div>
      )}
      {request.sellerNote && <p className="text-slate-500">Ghi chú của shop: {request.sellerNote}</p>}
    </article>
  );
}
