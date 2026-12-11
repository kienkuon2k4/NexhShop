import React from 'react';
import { Copy, ExternalLink, Truck } from 'lucide-react';
import { CARRIERS, SHIPMENT_STAGE_LABELS, trackingUrl } from '@nextshop/contracts';
import { notify } from '@/lib/notify';
import type { BuyerOrder } from '@/types';

/** Vận đơn của một đơn: đơn vị vận chuyển, mã (sao chép, tra cứu được) và chặng hiện tại. Đơn chưa bàn giao thì không hiện gì. */
export function ShipmentInfo({ order: { shipment, status } }: { order: Pick<BuyerOrder, 'shipment' | 'status'> }) {
  if (!shipment) return null;
  const { carrier, trackingCode, stage } = shipment;
  const url = trackingUrl(carrier, trackingCode);
  const failed = stage === 'DELIVERY_FAILED';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(trackingCode!);
      notify.success('Đã sao chép mã vận đơn.');
    } catch {
      // Trình duyệt không cho ghi clipboard (trang không chạy HTTPS...).
      notify.info(`Mã vận đơn: ${trackingCode}`);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700" data-testid="shipment">
      <span className="flex items-center gap-1.5 font-semibold"><Truck className="w-3.5 h-3.5 text-sky-700" /> {CARRIERS[carrier].label}</span>
      {trackingCode && (
        <button type="button" onClick={copy} aria-label={`Sao chép mã vận đơn ${trackingCode}`} className="flex items-center gap-1 font-mono font-bold text-slate-900 hover:underline cursor-pointer">
          {trackingCode} <Copy className="w-3 h-3 text-slate-400" />
        </button>
      )}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold text-sky-700 hover:underline">
          Tra cứu <ExternalLink className="w-3 h-3" />
        </a>
      )}
      {status === 'SHIPPED' && (
        <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${failed ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-sky-800'}`}>
          {SHIPMENT_STAGE_LABELS[stage]}
        </span>
      )}
    </div>
  );
}
