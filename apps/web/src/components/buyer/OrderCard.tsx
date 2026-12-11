'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, Eye, PackageCheck, MapPin, RotateCcw, Store, Truck, X } from 'lucide-react';
import { ChatShopButton } from '@/components/chat/ChatShopButton';
import { routes } from '@/components/marketplace/routes';
import { OrderItem } from '@/components/orders/OrderItem';
import { ShipmentInfo } from '@/components/orders/ShipmentInfo';
import type { BuyerOrder, Product } from '@/types';
import { formatVND } from '@/utils/format';
import { canRequestReturn, latestReturnFor, refundOf, type ReturnStatus } from '@/utils/order-ops';
import { ORDER_STATUS, PAYMENT_LABEL, formatAddress, formatClock } from '@/utils/order-labels';

const RETURN_STATUS: Record<ReturnStatus, { label: string; className: string }> = {
  REQUESTED: { label: '↩ Chờ shop duyệt trả hàng', className: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: '↩ Đã chấp nhận trả hàng', className: 'bg-violet-100 text-violet-800' },
  REJECTED: { label: '↩ Yêu cầu trả hàng bị từ chối', className: 'bg-rose-100 text-rose-800' },
};

const buttonClass = 'px-3 py-1.5 font-bold rounded-lg cursor-pointer flex items-center gap-1 disabled:opacity-60 disabled:cursor-wait';
const outlineButton = `${buttonClass} border border-slate-300 hover:bg-slate-50 text-slate-700`;

export function OrderCard({ order, busy, reviewedIds, onDetail, onShowQr, onReturn, onReview, onPay, onCancel, onReceived, onReorder }: {
  order: BuyerOrder;
  /** Đang chạy một thao tác trên đơn này. */
  busy: boolean;
  /** Các sản phẩm người mua đã đánh giá. */
  reviewedIds: readonly string[];
  onDetail: () => void;
  onShowQr: () => void;
  onReturn: () => void;
  onReview: (product: Product) => void;
  onPay: () => void;
  onCancel: () => void;
  onReceived: () => void;
  onReorder: () => void;
}) {
  const status = ORDER_STATUS[order.status];
  const latestReturn = latestReturnFor(order);
  const refund = refundOf(order);
  const awaitingPayment = order.status === 'AWAITING_PAYMENT' && !!order.checkoutId;

  return (
    <article className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" data-testid="order-card">
      <header className="bg-slate-50 px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-extrabold text-slate-900 text-sm">{order.orderNumber}</span>
          {order.shopName && <span className="text-slate-600 font-semibold flex items-center gap-1"><Store className="w-3.5 h-3.5 text-amber-500" /> {order.sellerId ? <Link href={routes.shop(order.sellerId)} className="hover:underline">{order.shopName}</Link> : order.shopName}</span>}
          <span className="text-slate-500 flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-slate-400" /> {order.createdAt}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${status.className}`}>{status.label}</span>
          {refund && (
            <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${refund.refundedAt ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
              {refund.refundedAt ? 'Đã hoàn' : 'Chờ hoàn'} {formatVND(refund.amount)}
            </span>
          )}
          {latestReturn && (
            <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${RETURN_STATUS[latestReturn.status].className}`}>{RETURN_STATUS[latestReturn.status].label}</span>
          )}
        </div>
      </header>

      <div className="p-4 sm:p-5 space-y-4">
        <ul className="divide-y divide-slate-100">
          {order.items.map(item => (
            <OrderItem
              key={`${item.product.id}|${item.selectedVariant ?? ''}`}
              item={item}
              onReview={order.status === 'DELIVERED' ? () => onReview(item.product) : undefined}
              reviewed={reviewedIds.includes(item.product.id)}
            />
          ))}
        </ul>

        <div className="text-slate-600 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="flex items-start gap-1.5 min-w-0"><MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" /> {order.shippingAddress.receiverName}, {formatAddress(order.shippingAddress)}</span>
          {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && order.shipment?.stage !== 'DELIVERY_FAILED' && (
            <span className="text-emerald-700 font-semibold flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> {order.deliveryEstimate}</span>
          )}
        </div>

        <ShipmentInfo order={order} />

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-slate-500">
            {PAYMENT_LABEL[order.paymentMethod]}
            {awaitingPayment && order.paymentDueAt && <span className="block text-amber-800 font-semibold">Thanh toán trước {formatClock(order.paymentDueAt)}</span>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-1">
              <span className="text-slate-500">Tổng: </span>
              <span className="font-black text-base text-rose-700">{formatVND(order.finalPrice)}</span>
            </span>
            <button type="button" onClick={onDetail} className={outlineButton}><Eye className="w-3.5 h-3.5" /> Chi tiết</button>
            {order.sellerId && order.shopName && (
              <ChatShopButton sellerId={order.sellerId} shopName={order.shopName} draft={`Cho mình hỏi về đơn ${order.orderNumber}: `}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700" />
            )}
            {awaitingPayment && order.paymentMethod === 'VIETQR' && (
              <button type="button" onClick={onShowQr} className={`${buttonClass} bg-sky-600 hover:bg-sky-500 text-white`}>Xem mã QR thanh toán</button>
            )}
            {awaitingPayment && order.paymentMethod === 'CARD' && (
              <button type="button" onClick={onPay} disabled={busy} className={`${buttonClass} bg-emerald-600 hover:bg-emerald-500 text-white`}>Thanh toán (giả lập)</button>
            )}
            {(order.status === 'PENDING' || order.status === 'AWAITING_PAYMENT') && (
              <button type="button" onClick={onCancel} disabled={busy} className={outlineButton}><X className="w-3 h-3" /> Hủy đơn</button>
            )}
            {order.status === 'SHIPPED' && (
              <button type="button" onClick={onReceived} disabled={busy} className={`${buttonClass} bg-emerald-600 hover:bg-emerald-500 text-white`}><PackageCheck className="w-3.5 h-3.5" /> Đã nhận được hàng</button>
            )}
            {canRequestReturn(order) && (
              <button type="button" onClick={onReturn} className={`${buttonClass} border border-rose-300 hover:bg-rose-50 text-rose-700`}><RotateCcw className="w-3 h-3" /> Trả hàng</button>
            )}
            <button type="button" onClick={onReorder} disabled={busy} className={`${buttonClass} bg-amber-400 hover:bg-amber-300 text-slate-950`}>Mua lại</button>
          </div>
        </div>
      </div>
    </article>
  );
}
