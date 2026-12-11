'use client';

import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { returnRefund } from '@nextshop/contracts';
import { Modal } from '@/components/ui/Modal';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { useAuth } from '@/context/AuthContext';
import { notify } from '@/lib/notify';
import type { BuyerOrder } from '@/types';
import { formatVND } from '@/utils/format';
import { RETURN_REASONS } from '@/utils/order-ops';

/** Gửi yêu cầu trả hàng: chọn từng sản phẩm (theo phân loại) và số lượng muốn trả. */
export function ReturnRequestModal({ order, onClose }: { order: BuyerOrder; onClose: () => void }) {
  const { requestReturn } = useAuth();
  // Số lượng trả của từng dòng trong đơn (cùng thứ tự với order.items); 0 là không trả.
  const [quantities, setQuantities] = useState(() => order.items.map(item => item.quantity));
  const [reason, setReason] = useState<string>(RETURN_REASONS[0]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const setQuantity = (index: number, value: number) => setQuantities(current => current.map((old, i) => (i === index ? value : old)));
  const chosen = order.items.map((item, index) => ({ item, quantity: quantities[index] })).filter(line => line.quantity > 0);
  const goods = chosen.reduce((sum, { item, quantity }) => sum + item.product.price * quantity, 0);
  const refund = returnRefund({ subtotal: order.totalPrice, discount: order.goodsDiscount ?? 0 }, goods);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!chosen.length) return setError('Hãy chọn ít nhất một sản phẩm muốn trả.');
    setError('');
    setSubmitting(true);
    try {
      await requestReturn(order.id, {
        items: chosen.map(({ item, quantity }) => ({
          productId: item.product.id,
          quantity,
          ...(item.selectedVariant ? { variant: item.selectedVariant } : {}),
        })),
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      notify.success('Đã gửi yêu cầu trả hàng. Shop sẽ duyệt trong mục đơn hàng.');
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không gửi được yêu cầu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title={`Trả hàng: đơn ${order.orderNumber}`} icon={<RotateCcw className="w-4 h-4 text-amber-400" />} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="font-bold text-slate-900 mb-2">Sản phẩm muốn trả</legend>
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {order.items.map((item, index) => (
              <li key={`${item.product.id}|${item.selectedVariant ?? ''}`} className="flex items-center gap-3 p-2.5">
                <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quantities[index] > 0}
                    onChange={event => setQuantity(index, event.target.checked ? item.quantity : 0)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900 truncate">{item.product.title}</span>
                    <span className="block text-[11px] text-slate-500">
                      {item.selectedVariant && `${item.selectedVariant} · `}Đã mua x{item.quantity} · {formatVND(item.product.price)} / sản phẩm
                    </span>
                  </span>
                </label>
                {quantities[index] > 0 && item.quantity > 1 && (
                  <QuantityStepper label={`Số lượng trả ${item.product.title}`} value={quantities[index]} max={item.quantity} onChange={value => setQuantity(index, value)} />
                )}
              </li>
            ))}
          </ul>
        </fieldset>

        <label className="block">
          <span className="block font-bold text-slate-900 mb-1.5">Lý do trả hàng</span>
          <select value={reason} onChange={event => setReason(event.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
            {RETURN_REASONS.map(text => <option key={text} value={text}>{text}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block font-bold text-slate-900 mb-1.5">Mô tả thêm (không bắt buộc)</span>
          <textarea value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={500} placeholder="Ví dụ: hộp bị móp, thiếu dây nguồn..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
        </label>

        <p className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex justify-between font-bold">
          <span className="text-slate-700">Số tiền dự kiến hoàn{refund < goods && ' (đã trừ phần mã giảm giá)'}</span>
          <span className="text-rose-700 text-sm">{formatVND(refund)}</span>
        </p>
        {order.paymentMethod === 'COD' && <p className="text-slate-600">Đơn trả tiền mặt nên tiền hoàn được chuyển vào tài khoản ngân hàng trong Hồ sơ của bạn.</p>}
        {error && <p className="text-rose-700 font-semibold" role="alert">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-300 rounded-xl font-bold cursor-pointer hover:bg-slate-50">Đóng</button>
          <button type="submit" disabled={submitting} className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl font-bold cursor-pointer disabled:opacity-60">
            {submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
