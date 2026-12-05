'use client';

import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RETURN_REASONS } from '@/utils/order-ops';
import { formatVND } from '@/utils/format';
import type { BuyerOrder } from '@/types';

export const ReturnRequestModal: React.FC<{ order: BuyerOrder; onClose: () => void; onSubmitted?: () => void }> = ({
  order,
  onClose,
  onSubmitted,
}) => {
  const [quantities, setQuantities] = useState<Record<string, number>>(
    () => Object.fromEntries(order.items.map(i => [i.product.id, i.quantity])),
  );
  const [reason, setReason] = useState<string>(RETURN_REASONS[0]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { requestReturn } = useAuth();

  const refund = order.items.reduce((sum, i) => sum + i.product.price * (quantities[i.product.id] ?? 0), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await requestReturn(order.id, {
        items: Object.entries(quantities).map(([productId, quantity]) => ({ productId, quantity })),
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onSubmitted?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được yêu cầu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs">
      <form onSubmit={submit} className="bg-white rounded-3xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden text-xs flex flex-col max-h-[90vh]" role="dialog" aria-label="Yêu cầu trả hàng">
        <div className="bg-[#273142] text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-amber-400" />
            <h3 className="font-black text-sm">Yêu cầu trả hàng / hoàn tiền #{order.orderNumber}</h3>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer" aria-label="Đóng">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          <div>
            <div className="font-bold text-slate-900 mb-2">Chọn sản phẩm và số lượng muốn trả</div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {order.items.map(item => (
                <label key={item.product.id} className="flex items-center gap-3 p-2.5">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{item.product.title}</div>
                    <div className="text-[10px] text-slate-500">Đã mua x{item.quantity} &bull; {formatVND(item.product.price)} / món</div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={item.quantity}
                    value={quantities[item.product.id] ?? 0}
                    onChange={e => setQuantities(q => ({ ...q, [item.product.id]: Math.max(0, Math.min(item.quantity, Math.floor(Number(e.target.value) || 0))) }))}
                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-center font-bold"
                    aria-label={`Số lượng trả ${item.product.title}`}
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="font-bold text-slate-900 mb-1.5">Lý do trả hàng</div>
            <select value={reason} onChange={e => setReason(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
              {RETURN_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          <div>
            <div className="font-bold text-slate-900 mb-1.5">Mô tả thêm (không bắt buộc)</div>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500} className="w-full px-3 py-2 border border-slate-300 rounded-xl" placeholder="Ví dụ: hộp bị móp, thiếu dây nguồn..." />
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex justify-between font-bold">
            <span className="text-slate-700">Số tiền dự kiến hoàn</span>
            <span className="text-rose-700 text-sm">{formatVND(refund)}</span>
          </div>

          {error && <div className="text-rose-700 font-semibold" role="alert">{error}</div>}
        </div>

        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-300 rounded-xl font-bold cursor-pointer hover:bg-slate-50">Huỷ</button>
          <button type="submit" disabled={submitting} className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl font-bold cursor-pointer disabled:opacity-60">{submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
        </div>
      </form>
    </div>
  );
};
