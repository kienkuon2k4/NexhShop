'use client';

import React, { useEffect, useState } from 'react';
import { MapPin, Truck } from 'lucide-react';
import { CARRIERS, SHIPMENT_STAGE_LABELS, carrierSchema, type Carrier, type OrderDto, type ShipmentProgress } from '@nextshop/contracts';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { coreApi, toUiOrder } from '@/lib/core-api';
import { confirmDialog, notify } from '@/lib/notify';
import type { BuyerOrder } from '@/types';
import { formatVND } from '@/utils/format';

type DialogProps = {
  order: BuyerOrder;
  onClose: () => void;
  /** Đơn do server trả về sau khi lưu. */
  onSaved: (order: BuyerOrder) => void;
};

const primaryButton = 'px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl font-bold cursor-pointer disabled:opacity-60 disabled:cursor-wait';
const outlineButton = 'px-4 py-2 border border-slate-300 rounded-xl font-bold cursor-pointer hover:bg-slate-50';

/** Gửi một thao tác trên đơn; server từ chối thì giữ hộp thoại mở và hiện lý do. */
function useOrderAction(order: BuyerOrder, { onSaved, onClose }: Pick<DialogProps, 'onSaved' | 'onClose'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (path: string, method: 'POST' | 'PUT', body: object, done: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { order: updated } = await coreApi<{ order: OrderDto }>(`/seller/orders/${encodeURIComponent(order.id)}/${path}`, { method, body });
      onSaved(toUiOrder(updated));
      notify.success(`Đơn ${order.orderNumber}: ${done}`);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được. Vui lòng thử lại.');
      setBusy(false);
    }
  };
  return { busy, error, send };
}

/** Bàn giao đơn đã đóng gói cho đơn vị vận chuyển, hoặc sửa vận đơn của đơn đang giao. */
export function ShipmentDialog({ order, onClose, onSaved }: DialogProps) {
  const editing = order.status === 'SHIPPED';
  const { busy, error, send } = useOrderAction(order, { onSaved, onClose });
  const [carriers, setCarriers] = useState<Carrier[]>(() => carrierSchema.options.filter(id => CARRIERS[id].tracking !== 'AUTO'));
  const [carrier, setCarrier] = useState<Carrier>(order.shipment?.carrier ?? 'GHN');
  const [code, setCode] = useState(order.shipment?.trackingCode ?? '');
  const needsCode = CARRIERS[carrier].tracking === 'MANUAL';

  useEffect(() => {
    let active = true;
    // Không tải được thì dùng danh sách mặc định; server vẫn kiểm tra khi lưu.
    coreApi<{ carriers: Carrier[] }>('/seller/orders/carriers').then(result => { if (active) setCarriers(result.carriers); }, () => {});
    return () => { active = false; };
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const shipment = { carrier, ...(needsCode ? { trackingCode: code } : {}) };
    void (editing ? send('shipment', 'PUT', shipment, 'đã lưu vận đơn') : send('status', 'POST', { status: 'SHIPPED', shipment }, 'đã bàn giao vận chuyển'));
  };

  return (
    <Modal title={`${editing ? 'Sửa vận đơn' : 'Bàn giao vận chuyển'}: ${order.orderNumber}`} icon={<Truck className="w-4 h-4 text-amber-400" />} onClose={onClose} className="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Đơn vị vận chuyển" required>
          <select value={carrier} onChange={event => setCarrier(event.target.value as Carrier)} className={inputClass}>
            {/* Đơn vị của vận đơn cũ có thể đã tắt: vẫn giữ để sửa được. */}
            {[...new Set([...carriers, carrier])].map(id => <option key={id} value={id}>{CARRIERS[id].label}</option>)}
          </select>
        </Field>
        {needsCode ? (
          <Field label="Mã vận đơn" required hint="Mã in trên phiếu gửi hàng, người mua dùng để tra cứu.">
            <input value={code} onChange={event => setCode(event.target.value)} required minLength={5} maxLength={40} autoComplete="off" className={`${inputClass} font-mono uppercase`} />
          </Field>
        ) : (
          <p className="text-slate-600">{carrier === 'SELF'
            ? 'Không cần mã vận đơn. Bạn cập nhật hành trình để người mua theo dõi.'
            : 'Mã vận đơn được tự sinh và hành trình tự chạy đến khi giao xong.'}</p>
        )}
        {error && <p className="text-rose-700 font-semibold" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={outlineButton}>Đóng</button>
          <button type="submit" disabled={busy} className={primaryButton}>{editing ? 'Lưu vận đơn' : 'Bàn giao'}</button>
        </div>
      </form>
    </Modal>
  );
}

const STAGES: { stage: ShipmentProgress['stage']; hint: string }[] = [
  { stage: 'IN_TRANSIT', hint: 'Vị trí hiện tại' },
  { stage: 'OUT_FOR_DELIVERY', hint: 'Giờ giao dự kiến, số điện thoại shipper' },
  { stage: 'DELIVERY_FAILED', hint: 'Lý do giao không thành công' },
];

/** Cập nhật hành trình của đơn đang giao; giao không thành công thì nhận hàng về để đóng đơn. */
export function ShipmentProgressDialog({ order, onClose, onSaved, onEdit }: DialogProps & { onEdit: () => void }) {
  const { busy, error, send } = useOrderAction(order, { onSaved, onClose });
  const current = order.shipment?.stage;
  const [stage, setStage] = useState<ShipmentProgress['stage']>(current === 'HANDED_OVER' ? 'IN_TRANSIT' : 'OUT_FOR_DELIVERY');
  const [note, setNote] = useState('');
  const failing = stage === 'DELIVERY_FAILED';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void send('shipment/progress', 'POST', { stage, ...(note.trim() ? { note: note.trim() } : {}) }, SHIPMENT_STAGE_LABELS[stage].toLowerCase());
  };
  const returned = async () => {
    const ok = await confirmDialog({
      title: `Hủy đơn ${order.orderNumber}?`,
      message: `Chỉ xác nhận khi hàng đã về tới shop. Hàng được cộng lại vào kho và đơn bị hủy.${
        order.paidAt ? ` Người mua được hoàn ${formatVND(order.finalPrice)}.` : ''}`,
      confirmLabel: 'Hàng đã về, hủy đơn', cancelLabel: 'Chưa', danger: true,
    });
    if (ok) await send('status', 'POST', { status: 'CANCELLED' }, 'đã nhận hàng về và hủy đơn');
  };

  return (
    <Modal title={`Hành trình giao hàng: ${order.orderNumber}`} icon={<MapPin className="w-4 h-4 text-amber-400" />} onClose={onClose} className="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <p className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
          <span>Hiện tại: <strong className="text-slate-900">{current && SHIPMENT_STAGE_LABELS[current]}</strong></span>
          <button type="button" onClick={onEdit} className="font-bold text-sky-700 hover:underline cursor-pointer">Sửa vận đơn</button>
        </p>
        {order.shipment?.automatic && (
          <p className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-sky-900">Hành trình NextShip đang tự chạy. Bạn cập nhật ở đây thì sẽ thôi tự chạy.</p>
        )}
        {current === 'DELIVERY_FAILED' && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-rose-900">
            <span>Không giao lại được nữa?</span>
            <button type="button" onClick={() => void returned()} disabled={busy} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg cursor-pointer disabled:opacity-60">Hàng đã về shop</button>
          </div>
        )}
        <fieldset className="space-y-2">
          <legend className="font-bold text-slate-700 mb-1">{current === 'DELIVERY_FAILED' ? 'Giao lại hoặc cập nhật' : 'Chặng mới'}</legend>
          {STAGES.map(item => (
            <label key={item.stage} className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded-xl cursor-pointer has-checked:border-amber-400 has-checked:bg-amber-50">
              <input type="radio" name="stage" checked={stage === item.stage} onChange={() => setStage(item.stage)} className="w-4 h-4 accent-amber-500" />
              <span className="font-semibold">{SHIPMENT_STAGE_LABELS[item.stage]}</span>
            </label>
          ))}
        </fieldset>
        <Field label="Ghi chú cho người mua" required={failing}>
          <input value={note} onChange={event => setNote(event.target.value)} required={failing} maxLength={300} placeholder={STAGES.find(item => item.stage === stage)!.hint} className={inputClass} />
        </Field>
        {error && <p className="text-rose-700 font-semibold" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={outlineButton}>Đóng</button>
          <button type="submit" disabled={busy} className={primaryButton}>Cập nhật</button>
        </div>
      </form>
    </Modal>
  );
}
