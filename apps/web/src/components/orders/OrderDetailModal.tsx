'use client';

import React from 'react';
import { MapPin, Package, StickyNote, Truck } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { BuyerOrder } from '@/types';
import { formatVND } from '@/utils/format';
import { ADDRESS_LABEL, ORDER_STATUS, PAYMENT_LABEL, formatAddress } from '@/utils/order-labels';
import { formatEventTime, refundOf } from '@/utils/order-ops';
import { OrderItem } from './OrderItem';
import { OrderTimeline } from './OrderTimeline';
import { ShipmentInfo } from './ShipmentInfo';

/** Chi tiết một đơn. `forSeller`: thêm phí sàn và số tiền shop nhận; `footer`: các nút thao tác. */
export function OrderDetailModal({ order, forSeller = false, footer, onClose }: {
  order: BuyerOrder;
  forSeller?: boolean;
  footer?: React.ReactNode;
  onClose: () => void;
}) {
  const { shippingAddress: address, items } = order;
  const refund = refundOf(order);
  return (
    <Modal title={`Đơn hàng ${order.orderNumber}`} icon={<Package className="w-4 h-4 text-amber-400" />} onClose={onClose} footer={footer} className="max-w-xl" closeOnOutsideClick>
      <div className="space-y-4">
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500">Đặt lúc {order.createdAt}{!forSeller && order.shopName && ` · ${order.shopName}`}</span>
          <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${ORDER_STATUS[order.status].className}`}>{ORDER_STATUS[order.status].label}</span>
        </p>

        <section className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
          <h3 className="font-bold text-slate-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-emerald-600" /> Địa chỉ nhận hàng</span>
            <span className="font-semibold text-slate-600">{ADDRESS_LABEL[address.label]}</span>
          </h3>
          <p className="font-extrabold text-slate-900">{address.receiverName} · {address.phone}</p>
          <p className="text-slate-600">{formatAddress(address)}</p>
          <p className="text-emerald-700 font-semibold flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> {order.deliveryEstimate}</p>
          <ShipmentInfo order={order} />
          {order.note && <p className="text-slate-600 flex items-start gap-1"><StickyNote className="w-3.5 h-3.5 shrink-0" /> {order.note}</p>}
        </section>

        <OrderTimeline order={order} />

        <section className="border border-slate-200 rounded-xl p-3.5">
          <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2 mb-2">Sản phẩm ({items.reduce((sum, item) => sum + item.quantity, 0)})</h3>
          <ul className="divide-y divide-slate-100">
            {items.map(item => <OrderItem key={`${item.product.id}|${item.selectedVariant ?? ''}`} item={item} />)}
          </ul>
        </section>

        <dl className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-slate-600">
          <Row label="Tiền hàng" value={formatVND(order.totalPrice)} />
          <Row label="Phí vận chuyển" value={formatVND(order.shippingFee)} />
          {!!order.voucherDiscount && <Row label={`Mã ${order.voucherCode ?? 'giảm giá'}`} value={`-${formatVND(order.voucherDiscount)}`} className="text-emerald-700" />}
          <Row label="Cách thanh toán" value={PAYMENT_LABEL[order.paymentMethod]} />
          {order.paidAt && <Row label="Đã thanh toán" value={formatEventTime(order.paidAt)} className="text-emerald-700" />}
          {refund && (
            <Row
              label={refund.refundedAt ? `Đã hoàn tiền ${formatEventTime(refund.refundedAt)}` : 'Chờ hoàn tiền'}
              value={formatVND(refund.amount)}
              className={refund.refundedAt ? 'text-emerald-700' : 'text-amber-800'}
            />
          )}
          <Row label={forSeller ? 'Người mua trả' : 'Tổng thanh toán'} value={formatVND(order.finalPrice)} className="text-sm font-black text-rose-700 border-t border-slate-200 pt-2" />
          {forSeller && order.status !== 'CANCELLED' && order.commissionFee !== undefined && (
            <>
              <Row label={`Phí sàn (${order.commissionRate}% tiền hàng)`} value={`-${formatVND(order.commissionFee)}`} />
              <Row label="Shop nhận khi giao thành công" value={formatVND(order.finalPrice - order.commissionFee)} className="font-bold text-slate-900" />
            </>
          )}
        </dl>
      </div>
    </Modal>
  );
}

function Row({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex justify-between gap-2 ${className}`}>
      <dt>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
