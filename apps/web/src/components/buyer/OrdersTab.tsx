'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Package, QrCode, Search, Star } from 'lucide-react';
import VietQrPayment from '@/components/cart/VietQrPayment';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { OrderDetailModal } from '@/components/orders/OrderDetailModal';
import { ReturnRequestModal } from '@/components/orders/ReturnRequestModal';
import { ReviewForm } from '@/components/reviews/ReviewForm';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { confirmDialog, notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import { useOrderSearch } from '@/lib/use-order-search';
import { fetchProducts } from '@/lib/use-products';
import { useRefundAccount } from '@/lib/use-refund-account';
import type { BuyerOrder, OrderStatus, Product } from '@/types';
import { formatVND, shorten } from '@/utils/format';
import { OrderCard } from './OrderCard';

type Filter = 'ALL' | 'IN_PROGRESS' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

const FILTERS: { id: Filter; label: string; statuses?: readonly OrderStatus[] }[] = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'IN_PROGRESS', label: 'Đang xử lý', statuses: ['AWAITING_PAYMENT', 'PENDING', 'PACKING'] },
  { id: 'SHIPPED', label: 'Đang giao', statuses: ['SHIPPED'] },
  { id: 'DELIVERED', label: 'Đã nhận', statuses: ['DELIVERED'] },
  { id: 'CANCELLED', label: 'Đã hủy', statuses: ['CANCELLED'] },
];

const matches = (order: BuyerOrder, statuses: readonly OrderStatus[] | undefined) => !statuses || statuses.includes(order.status);

/** Hộp thoại đang mở. Lưu id đơn (không lưu bản sao) để luôn hiện trạng thái mới nhất của đơn. */
type Dialog =
  | { kind: 'detail' | 'return' | 'qr'; orderId: string }
  | { kind: 'review'; product: Pick<Product, 'id' | 'title'> };

export function OrdersTab() {
  const router = useRouter();
  const { buyerOrders, buyerOrdersLoaded, cancelOrder, confirmReceived, payCheckout } = useAuth();
  const { addToCart } = useMarketplace();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useOrderSearch();
  const { waiting: waitingRefunds } = useRefundAccount().data;
  const reviewed = useCoreResource<string[]>('/me/reviews', (data: { productIds: string[] }) => data.productIds, [], 120_000);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // Đơn đang chạy một thao tác (hủy, thanh toán, mua lại): khóa nút để không bấm hai lần.
  const [busyId, setBusyId] = useState<string | null>(null);
  const close = () => setDialog(null);

  if (!buyerOrdersLoaded) return <ContentLoading label="Đang tải đơn mua..." />;

  const run = async (order: BuyerOrder, action: () => Promise<void>, fallback: string) => {
    if (busyId) return;
    setBusyId(order.id);
    try {
      await action();
    } catch (error) {
      notify.error(error, fallback);
    } finally {
      setBusyId(null);
    }
  };
  const cancel = async (order: BuyerOrder) => {
    const ok = await confirmDialog({
      title: `Hủy đơn ${order.orderNumber}?`, message: `Hàng được trả lại kho, không khôi phục được đơn đã hủy.${
        order.paidAt ? ` NextShop sẽ hoàn ${formatVND(order.finalPrice)} bạn đã thanh toán.` : ''}`,
      confirmLabel: 'Hủy đơn', cancelLabel: 'Giữ đơn', danger: true,
    });
    if (ok) await run(order, async () => { await cancelOrder(order.id); notify.success('Đã hủy đơn.'); }, 'Không hủy được đơn. Vui lòng thử lại.');
  };
  const received = async (order: BuyerOrder) => {
    const ok = await confirmDialog({
      title: `Đã nhận được đơn ${order.orderNumber}?`, message: 'Chỉ xác nhận khi bạn đã nhận và kiểm tra hàng. Sau đó bạn vẫn gửi được yêu cầu trả hàng.',
      confirmLabel: 'Đã nhận được hàng', cancelLabel: 'Chưa',
    });
    if (ok) await run(order, async () => { await confirmReceived(order.id); notify.success('Cảm ơn bạn đã xác nhận nhận hàng.'); }, 'Không xác nhận được. Vui lòng thử lại.');
  };
  const pay = (order: BuyerOrder) => run(order, async () => {
    await payCheckout(order.checkoutId!);
    notify.success('Đã thanh toán.');
  }, 'Không thanh toán được. Vui lòng thử lại.');
  const reorder = (order: BuyerOrder) => run(order, async () => {
    // Giá, tồn kho và phân loại có thể đã đổi từ lúc mua: luôn lấy bản mới nhất của sản phẩm.
    const products = new Map((await fetchProducts(order.items.map(item => item.product.id))).map(product => [product.id, product]));
    let added = 0;
    for (const { product: bought, quantity, selectedVariant } of order.items) {
      const product = products.get(bought.id);
      if (!product) notify.error(`"${shorten(bought.title)}" không còn bán.`);
      else if (addToCart(product, quantity, selectedVariant)) added += 1;
    }
    if (added) router.push(routes.cart);
  }, 'Không tải được sản phẩm của đơn này.');

  const words = query.trim().toLowerCase();
  const statuses = FILTERS.find(item => item.id === filter)?.statuses;
  const orders = buyerOrders.filter(order => matches(order, statuses) && (!words
    || order.orderNumber.toLowerCase().includes(words)
    || order.items.some(item => item.product.title.toLowerCase().includes(words))));
  const dialogOrder = dialog && 'orderId' in dialog ? buyerOrders.find(order => order.id === dialog.orderId) : undefined;

  return (
    <section aria-label="Đơn mua" className="space-y-4">
      {waitingRefunds.length > 0 && (
        <p role="status" className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>{formatVND(waitingRefunds.reduce((sum, item) => sum + item.amount, 0))}</strong> chờ hoàn cho đơn {waitingRefunds.map(item => item.orderNumber).join(', ')}. NextShop cần tài khoản ngân hàng để chuyển cho bạn.
          </span>
          <Link href={routes.buyer('profile')} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 font-bold">Thêm tài khoản</Link>
        </p>
      )}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          {FILTERS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              aria-pressed={filter === item.id}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer shrink-0 ${filter === item.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {item.label} ({buyerOrders.filter(order => matches(order, item.statuses)).length})
            </button>
          ))}
        </div>
        <label className="relative w-full md:w-64">
          <span className="sr-only">Tìm đơn mua</span>
          <input
            type="search"
            placeholder="Tìm mã đơn hoặc sản phẩm..."
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg outline-none focus:border-amber-400"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
        </label>
      </div>

      {orders.length === 0 && (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-3">
          <Package className="w-12 h-12 text-slate-300 mx-auto" />
          <p className="font-bold text-slate-800 text-base">{buyerOrders.length ? 'Không có đơn nào khớp' : 'Bạn chưa có đơn hàng nào'}</p>
          {!buyerOrders.length && (
            <Link href={routes.home()} className="inline-block px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl">Xem sản phẩm</Link>
          )}
        </div>
      )}
      {orders.map(order => (
        <OrderCard
          key={order.id}
          order={order}
          busy={busyId === order.id}
          reviewedIds={reviewed.data}
          onDetail={() => setDialog({ kind: 'detail', orderId: order.id })}
          onShowQr={() => setDialog({ kind: 'qr', orderId: order.id })}
          onReturn={() => setDialog({ kind: 'return', orderId: order.id })}
          onReview={product => setDialog({ kind: 'review', product })}
          onPay={() => pay(order)}
          onCancel={() => cancel(order)}
          onReceived={() => received(order)}
          onReorder={() => reorder(order)}
        />
      ))}

      {dialog?.kind === 'detail' && dialogOrder && <OrderDetailModal order={dialogOrder} onClose={close} />}
      {dialog?.kind === 'return' && dialogOrder && <ReturnRequestModal order={dialogOrder} onClose={close} />}
      {dialog?.kind === 'qr' && dialogOrder?.checkoutId && (
        <Modal title="Thanh toán VietQR" icon={<QrCode className="w-4 h-4 text-amber-400" />} onClose={close} className="max-w-md" closeOnOutsideClick>
          <VietQrPayment checkoutId={dialogOrder.checkoutId} onPaid={() => { close(); notify.success('Đã nhận được thanh toán.'); }} />
        </Modal>
      )}
      {dialog?.kind === 'review' && (
        <Modal title={`Đánh giá: ${dialog.product.title}`} icon={<Star className="w-4 h-4 fill-amber-400 text-amber-400" />} onClose={close}>
          <ReviewForm productId={dialog.product.id} onSubmitted={() => { close(); void reviewed.refresh().catch(() => {}); }} onCancel={close} />
        </Modal>
      )}
    </section>
  );
}
