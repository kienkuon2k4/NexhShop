'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, MapPin, Package, XCircle } from 'lucide-react';
import type { CheckoutDto } from '@nextshop/contracts';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { toUiOrder } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import type { BuyerOrder } from '@/types';
import { formatVND } from '@/utils/format';
import { ORDER_STATUS, PAYMENT_LABEL, formatAddress, formatClock } from '@/utils/order-labels';
import VietQrPayment from './VietQrPayment';

const linkClass = 'px-6 py-2.5 font-bold rounded-xl text-xs text-center';
const primaryLink = `${linkClass} bg-amber-400 hover:bg-amber-300 text-slate-950`;
const secondaryLink = `${linkClass} bg-[#273142] hover:bg-[#1f2735] text-white`;

/** Kết quả một lần đặt hàng: các đơn đã tạo (mỗi gian hàng một đơn) và phần thanh toán của đơn trả trước. */
export function PlacedOrders({ checkoutId }: { checkoutId: string }) {
  const { sessionUserId } = useAuth();
  const { openLogin } = useMarketplace();
  const { data: checkout, error, refresh } = useCoreResource<CheckoutDto | null>(
    sessionUserId ? `/me/checkouts/${encodeURIComponent(checkoutId)}` : null,
    (data: { checkout: CheckoutDto }) => data.checkout, null, 4_000);

  if (sessionUserId === null) {
    return (
      <Message title="Đăng nhập để xem đơn hàng" text="Đơn hàng nằm trong tài khoản đã đặt.">
        <button type="button" onClick={() => openLogin()} className={`${primaryLink} cursor-pointer`}>Đăng nhập</button>
      </Message>
    );
  }
  if (!checkout) {
    if (error && (error.status === 404 || error.status === 400)) {
      return <Message title="Không tìm thấy đơn hàng" text="Link không đúng, hoặc đơn thuộc tài khoản khác."><OrdersLink /></Message>;
    }
    return <ContentLoading label={error ? 'Không tải được đơn hàng, đang thử lại...' : 'Đang tải đơn hàng...'} />;
  }
  if (checkout.status === 'PROCESSING') {
    return (
      <Message icon={<Clock className="w-9 h-9 text-amber-600" />} title="Đã nhận đơn, đang chờ kho xác nhận"
        text="Trang này tự cập nhật. Bạn cũng có thể xem lại trong mục Đơn mua.">
        <OrdersLink />
      </Message>
    );
  }
  if (checkout.status === 'REJECTED') {
    return (
      <Message icon={<XCircle className="w-9 h-9 text-rose-600" />} title="Không đặt được hàng"
        text={checkout.error?.message ?? 'Kho từ chối đơn hàng. Bạn chưa bị trừ tiền.'}>
        <Link href={routes.home()} className={primaryLink}>Tiếp tục mua sắm</Link>
      </Message>
    );
  }
  return <Summary checkoutId={checkoutId} orders={checkout.orders.map(toUiOrder)} onChanged={() => void refresh().catch(() => {})} />;
}

function Summary({ checkoutId, orders, onChanged }: { checkoutId: string; orders: BuyerOrder[]; onChanged: () => void }) {
  const [first] = orders;
  const awaiting = orders.filter(order => order.status === 'AWAITING_PAYMENT');
  const cancelled = orders.every(order => order.status === 'CANCELLED');
  const dueAt = awaiting[0]?.paymentDueAt;
  const address = first.shippingAddress;

  return (
    <div className="max-w-2xl mx-auto my-2 sm:my-6 bg-white p-5 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-5 text-xs" data-testid="placed-orders">
      <div className="text-center space-y-2">
        {cancelled ? <XCircle className="w-14 h-14 text-slate-400 mx-auto" /> : <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />}
        <h1 className="text-xl sm:text-2xl font-black text-slate-900">
          {cancelled ? 'Đơn hàng đã hủy' : awaiting.length ? 'Đã đặt hàng, chờ thanh toán' : 'Đặt hàng thành công'}
        </h1>
        <p className="text-slate-600">
          {cancelled
            ? 'Hàng đã được trả lại kho.'
            : orders.length > 1 ? `Giỏ hàng có ${orders.length} gian hàng nên được tách thành ${orders.length} đơn.` : 'Cảm ơn bạn đã mua sắm tại NextShop.'}
        </p>
      </div>

      {awaiting.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
          <p className="text-slate-700">
            Hàng được giữ cho bạn{dueAt && <> đến <strong>{formatClock(dueAt)}</strong></>}. Quá hạn chưa thanh toán thì đơn tự hủy.
          </p>
          {first.paymentMethod === 'VIETQR'
            ? <VietQrPayment checkoutId={checkoutId} onPaid={onChanged} />
            : <PayByCard checkoutId={checkoutId} onPaid={onChanged} />}
        </div>
      )}
      {first.paymentMethod !== 'COD' && !awaiting.length && !cancelled && (
        <p className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 font-bold text-emerald-800">✓ Đã thanh toán. Shop sẽ xác nhận và chuẩn bị hàng.</p>
      )}

      <ul className="space-y-2.5">
        {orders.map(order => (
          <li key={order.id} className="border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-black text-slate-900 text-sm" data-testid="order-number">{order.orderNumber}</div>
              <div className="text-slate-500">{order.shopName} · {order.items.reduce((sum, item) => sum + item.quantity, 0)} sản phẩm</div>
              {order.status !== 'CANCELLED' && <div className="text-emerald-700 font-semibold mt-0.5">{order.deliveryEstimate}</div>}
            </div>
            <div className="text-right">
              <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${ORDER_STATUS[order.status].className}`}>{ORDER_STATUS[order.status].label}</span>
              <div className="font-black text-rose-700 text-sm mt-1.5">{formatVND(order.finalPrice)}</div>
            </div>
          </li>
        ))}
      </ul>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
        <p className="flex items-start gap-2 text-slate-700">
          <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
          <span><strong className="text-slate-900">{address.receiverName}</strong> · {address.phone}<br />{formatAddress(address)}</span>
        </p>
        <p className="flex justify-between gap-2 border-t border-slate-200 pt-2">
          <span className="text-slate-600">{PAYMENT_LABEL[first.paymentMethod]}</span>
          <strong className="text-rose-700 text-sm">{formatVND(orders.reduce((sum, order) => sum + order.finalPrice, 0))}</strong>
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
        <OrdersLink />
        <Link href={routes.home()} className={primaryLink}>Tiếp tục mua sắm</Link>
      </div>
    </div>
  );
}

/** Cổng thẻ giả lập: thanh toán cho cả lần đặt hàng. */
function PayByCard({ checkoutId, onPaid }: { checkoutId: string; onPaid: () => void }) {
  const { payCheckout } = useAuth();
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    setBusy(true);
    try {
      await payCheckout(checkoutId);
      onPaid();
    } catch (error) {
      notify.error(error, 'Không thanh toán được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={pay} disabled={busy} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer disabled:opacity-60">
      {busy ? 'Đang xác nhận...' : 'Thanh toán bằng thẻ (giả lập)'}
    </button>
  );
}

const OrdersLink = () => (
  <Link href={routes.buyer('orders')} className={secondaryLink}>Xem đơn mua</Link>
);

function Message({ icon = <Package className="w-9 h-9 text-slate-400" />, title, text, children }: {
  icon?: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm max-w-md mx-auto text-center my-8 space-y-4">
      <div className="flex justify-center">{icon}</div>
      <h1 className="text-lg font-black text-slate-900">{title}</h1>
      <p className="text-xs text-slate-600">{text}</p>
      <div className="flex justify-center">{children}</div>
    </div>
  );
}
