'use client';

import React, { useState } from 'react';
import { Eye, MapPin, Package, Search } from 'lucide-react';
import type { OrderDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { OrderDetailModal } from '@/components/orders/OrderDetailModal';
import { ShipmentInfo } from '@/components/orders/ShipmentInfo';
import { coreApi, toUiOrder } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useOrderSearch } from '@/lib/use-order-search';
import type { BuyerOrder, OrderStatus } from '@/types';
import { formatVND } from '@/utils/format';
import { ORDER_STATUS, PAYMENT_LABEL } from '@/utils/order-labels';
import { ReturnRequestsPanel } from './ReturnRequestsPanel';
import { ShipmentDialog, ShipmentProgressDialog } from './ShipmentDialogs';

type Filter = 'ALL' | OrderStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING', label: 'Chờ xác nhận' },
  { id: 'PACKING', label: 'Đang đóng hàng' },
  { id: 'SHIPPED', label: 'Đang giao' },
  { id: 'DELIVERED', label: 'Đã giao' },
  { id: 'AWAITING_PAYMENT', label: 'Chờ thanh toán' },
  { id: 'CANCELLED', label: 'Đã hủy' },
];

/** Bước tiếp theo shop làm với đơn ở từng trạng thái. */
const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string; className: string }>> = {
  PENDING: { status: 'PACKING', label: 'Xác nhận & đóng gói', className: 'bg-amber-400 hover:bg-amber-300 text-slate-950' },
  PACKING: { status: 'SHIPPED', label: 'Bàn giao vận chuyển', className: 'bg-sky-600 hover:bg-sky-500 text-white' },
  SHIPPED: { status: 'DELIVERED', label: 'Khách đã nhận hàng', className: 'bg-emerald-600 hover:bg-emerald-500 text-white' },
};

/** Đơn hàng của shop. `replaceOrder`: thay một đơn bằng bản server vừa trả về. */
export function OrdersTab({ orders, ready, replaceOrder }: {
  orders: BuyerOrder[];
  ready: boolean;
  replaceOrder: (order: BuyerOrder) => void;
}) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useOrderSearch();
  // Lưu id (không lưu bản sao) để hộp chi tiết luôn hiện trạng thái mới nhất của đơn.
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Hộp thoại vận đơn đang mở: nhập vận đơn (bàn giao, sửa) hoặc cập nhật hành trình.
  const [shipping, setShipping] = useState<{ kind: 'shipment' | 'progress'; orderId: string } | null>(null);

  if (!ready) return <ContentLoading label="Đang tải đơn hàng..." />;

  const advance = async (order: BuyerOrder, status: OrderStatus) => {
    if (busyId) return;
    setBusyId(order.id);
    try {
      const { order: updated } = await coreApi<{ order: OrderDto }>(`/seller/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'POST', body: { status },
      });
      replaceOrder(toUiOrder(updated));
      notify.success(`Đơn ${order.orderNumber}: ${ORDER_STATUS[status].label}`);
    } catch (error) {
      notify.error(error, 'Không cập nhật được trạng thái đơn.');
    } finally {
      setBusyId(null);
    }
  };
  // Server hoàn tiền và nhập lại kho khi duyệt trả hàng.
  const resolveReturn = async (returnId: string, approve: boolean, sellerNote?: string) => {
    const { order } = await coreApi<{ order: OrderDto }>(`/seller/returns/${encodeURIComponent(returnId)}/resolve`, {
      method: 'POST', body: { approve, ...(sellerNote ? { sellerNote } : {}) },
    });
    replaceOrder(toUiOrder(order));
  };
  const nextButtons = (order: BuyerOrder) => {
    const step = NEXT_STEP[order.status];
    // Bàn giao thì phải nhập vận đơn trước.
    const onStep = () => (step?.status === 'SHIPPED' ? setShipping({ kind: 'shipment', orderId: order.id }) : void advance(order, step!.status));
    return step && (<>
      {order.status === 'SHIPPED' && (
        <button type="button" onClick={() => setShipping({ kind: order.shipment ? 'progress' : 'shipment', orderId: order.id })}
          className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold rounded-lg cursor-pointer flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5" /> {order.shipment ? 'Cập nhật hành trình' : 'Nhập vận đơn'}
        </button>
      )}
      <button type="button" onClick={onStep} disabled={busyId === order.id}
        className={`px-3.5 py-1.5 font-bold rounded-lg cursor-pointer disabled:opacity-60 disabled:cursor-wait ${step.className}`}>
        {step.label}
      </button>
    </>);
  };

  const words = query.trim().toLowerCase();
  const shown = orders.filter(order => (filter === 'ALL' || order.status === filter) && (!words
    || order.orderNumber.toLowerCase().includes(words)
    || order.shippingAddress.receiverName.toLowerCase().includes(words)
    || order.shippingAddress.phone.includes(words)
    || order.items.some(item => item.product.title.toLowerCase().includes(words))));
  const open = orders.find(order => order.id === openId);
  const shippingOrder = orders.find(order => order.id === shipping?.orderId);

  return (
    <div className="space-y-4">
      <ReturnRequestsPanel returns={orders.flatMap(order => order.returns ?? [])} onResolve={resolveReturn} />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Trạng thái đơn">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded-lg px-3 py-1.5 font-bold cursor-pointer shrink-0 ${filter === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {label} ({id === 'ALL' ? orders.length : orders.filter(order => order.status === id).length})
            </button>
          ))}
        </div>
        <label className="relative w-full md:w-64 shrink-0">
          <span className="sr-only">Tìm đơn hàng</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Mã đơn, người nhận, sản phẩm..."
            className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-xl outline-none focus:border-amber-400" />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
        </label>
      </div>

      {shown.length === 0 && (
        <div className="p-10 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
          <Package className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="font-bold">{orders.length ? 'Không có đơn nào khớp.' : 'Shop chưa có đơn hàng nào.'}</p>
        </div>
      )}
      <ul className="space-y-3">
        {shown.map(order => (
          <li key={order.id} className="p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4" data-testid="seller-order">
            <div className="space-y-1.5 min-w-0">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <strong className="text-slate-900">{order.orderNumber}</strong>
                <span className="text-slate-500">{order.createdAt}</span>
                <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${ORDER_STATUS[order.status].className}`}>{ORDER_STATUS[order.status].label}</span>
              </p>
              <ul className="text-slate-700">
                {order.items.map(item => (
                  <li key={`${item.product.id}|${item.selectedVariant ?? ''}`} className="truncate">
                    {item.product.title}{item.selectedVariant && <strong> ({item.selectedVariant})</strong>} <strong>x{item.quantity}</strong>
                  </li>
                ))}
              </ul>
              <p className="text-slate-500">
                {order.shippingAddress.receiverName} · <strong className="text-rose-700">{formatVND(order.finalPrice)}</strong> · {PAYMENT_LABEL[order.paymentMethod]}
              </p>
              <ShipmentInfo order={order} />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" onClick={() => setOpenId(order.id)} className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold rounded-lg cursor-pointer flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Chi tiết
              </button>
              {nextButtons(order)}
            </div>
          </li>
        ))}
      </ul>

      {open && <OrderDetailModal order={open} forSeller footer={nextButtons(open)} onClose={() => setOpenId(null)} />}
      {shippingOrder && shipping?.kind === 'shipment' && <ShipmentDialog order={shippingOrder} onSaved={replaceOrder} onClose={() => setShipping(null)} />}
      {shippingOrder && shipping?.kind === 'progress' && (
        <ShipmentProgressDialog order={shippingOrder} onSaved={replaceOrder} onClose={() => setShipping(null)}
          onEdit={() => setShipping({ kind: 'shipment', orderId: shippingOrder.id })} />
      )}
    </div>
  );
}
