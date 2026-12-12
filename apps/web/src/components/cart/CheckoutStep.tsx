'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Banknote, CheckCircle2, CreditCard, Lock, QrCode, TriangleAlert, Truck, Zap } from 'lucide-react';
import {
  DELIVERY_ESTIMATES, SHIPPING_FEE_PER_SHOP, effectiveUnitPrice, type CheckoutRequest, type PaymentMethod, type ShippingMethod,
} from '@nextshop/contracts';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { useAuth } from '@/context/AuthContext';
import { CoreApiError } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import type { CartItem } from '@/types';
import { formatVND } from '@/utils/format';
import { PAYMENT_LABEL } from '@/utils/order-labels';
import { newUuid } from '@/utils/uuid';
import { AddressPicker } from './AddressPicker';
import { PriceSummary } from './PriceSummary';
import { RadioCard } from './RadioCard';
import { VoucherBox } from './VoucherBox';
import type { VoucherState } from './use-voucher';

export type CheckoutOptions = {
  addressId?: string;
  shippingMethod: ShippingMethod;
  paymentMethod: PaymentMethod;
  note: string;
};
export const DEFAULT_OPTIONS: CheckoutOptions = { shippingMethod: 'EXPRESS_2H', paymentMethod: 'COD', note: '' };

const SHIPPING: { method: ShippingMethod; icon: typeof Truck; title: string }[] = [
  { method: 'EXPRESS_2H', icon: Zap, title: 'NextPass Hỏa Tốc' },
  { method: 'STANDARD', icon: Truck, title: 'Giao tiêu chuẩn' },
];
const PAYMENTS: { method: PaymentMethod; icon: typeof Banknote; text: string }[] = [
  { method: 'COD', icon: Banknote, text: 'Trả tiền mặt cho người giao hàng.' },
  { method: 'VIETQR', icon: QrCode, text: 'Đặt xong bạn nhận mã QR đúng số tiền; đơn được xác nhận ngay khi ngân hàng báo nhận tiền.' },
  { method: 'CARD', icon: CreditCard, text: 'Cổng thẻ giả lập của bài lab: không nhập số thẻ, không trừ tiền thật.' },
];

/** Bước 2: địa chỉ, cách giao, cách thanh toán rồi đặt hàng. `blocked`: giỏ có sản phẩm chưa đặt được. */
export function CheckoutStep({ items, blocked, voucher, options, onOptionsChange, onPlaced }: {
  items: CartItem[];
  blocked: boolean;
  voucher: VoucherState;
  options: CheckoutOptions;
  onOptionsChange: (options: CheckoutOptions) => void;
  onPlaced: (checkoutId: string) => void;
}) {
  const { currentUser, addresses, placeOrder } = useAuth();
  const { cart, openLogin } = useMarketplace();
  const [placing, setPlacing] = useState(false);
  // Mã của lần đặt hàng: bấm lại sau lỗi mạng dùng lại mã cũ nên không tạo đơn trùng.
  const checkoutId = useRef<string | null>(null);

  const set = <K extends keyof CheckoutOptions>(key: K, value: CheckoutOptions[K]) => onOptionsChange({ ...options, [key]: value });
  // Chưa chọn (hoặc địa chỉ đã chọn vừa bị xóa) thì dùng địa chỉ mặc định.
  const address = addresses.find(item => item.id === options.addressId) ?? addresses.find(item => item.isDefault) ?? addresses[0];
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  const submit = async () => {
    if (!currentUser) return openLogin('Đăng nhập để đặt hàng.');
    if (!address) return notify.error('Hãy thêm địa chỉ nhận hàng trước khi đặt hàng.');
    if (placing || blocked) return;
    const id = checkoutId.current ??= newUuid();
    const request: CheckoutRequest = {
      checkoutId: id,
      items: items.map(item => ({
        productId: item.product.id,
        quantity: item.quantity,
        ...(item.selectedVariant ? { variant: item.selectedVariant } : {}),
      })),
      addressId: address.id,
      paymentMethod: options.paymentMethod,
      shippingMethod: options.shippingMethod,
      ...(voucher.applied && !voucher.problem ? { voucherCode: voucher.applied.code } : {}),
      ...(options.note.trim() ? { note: options.note.trim() } : {}),
      // Server tính lại; lệch (giá vừa đổi) thì từ chối để người mua xem lại chứ không âm thầm thu khác số đang hiện.
      expectedTotal: voucher.pricing.total,
    };
    setPlacing(true);
    try {
      await placeOrder(request);
      checkoutId.current = null;
      onPlaced(id);
    } catch (error) {
      // Server từ chối hẳn (hết hàng, giá đổi, mã giảm giá...): không có đơn nào, lần sau dùng mã mới và lấy lại giá, tồn kho.
      if (error instanceof CoreApiError && error.status !== 0 && error.status < 500) {
        checkoutId.current = null;
        cart.refresh();
      }
      notify.error(error, 'Không đặt được hàng. Vui lòng thử lại.');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <Link href={routes.cart} className="inline-flex items-center gap-1.5 text-[#007185] hover:underline font-bold">
        <ArrowLeft className="w-4 h-4" /> Quay lại giỏ hàng
      </Link>
      <h1 className="text-xl font-black text-slate-900">Thanh toán</h1>

      {blocked && (
        <p role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
          <TriangleAlert className="w-4 h-4 shrink-0" />
          <span>
            {cart.ready ? 'Trong giỏ có sản phẩm chưa đặt được (hết hàng hoặc cần chọn lại phân loại).' : 'Đang cập nhật giá và tồn kho...'}{' '}
            <Link href={routes.cart} className="underline font-bold">Xem giỏ hàng</Link>
          </span>
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          <Section step={1} title="Địa chỉ nhận hàng">
            {currentUser ? (
              <AddressPicker selectedId={address?.id} onSelect={id => set('addressId', id)} />
            ) : (
              <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <span className="font-semibold text-slate-700">Đăng nhập để chọn địa chỉ nhận hàng và đặt hàng.</span>
                <button type="button" onClick={submit} className="px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl cursor-pointer flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" /> Đăng nhập
                </button>
              </div>
            )}
          </Section>

          <Section step={2} title="Cách giao hàng">
            <div className="space-y-2.5">
              {SHIPPING.map(({ method, icon: Icon, title }) => (
                <RadioCard key={method} name="shipping" checked={options.shippingMethod === method} onSelect={() => set('shippingMethod', method)}>
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900 flex items-center gap-1.5"><Icon className="w-4 h-4 text-emerald-600" /> {title}</span>
                    <span className="font-bold text-slate-800">{formatVND(SHIPPING_FEE_PER_SHOP)} / gian hàng</span>
                  </span>
                  <span className="block text-slate-500 mt-0.5">{DELIVERY_ESTIMATES[method].split(': ')[1]}</span>
                </RadioCard>
              ))}
            </div>
            <input
              value={options.note}
              onChange={event => set('note', event.target.value)}
              maxLength={500}
              placeholder="Ghi chú cho shop hoặc người giao (không bắt buộc)"
              aria-label="Ghi chú giao hàng"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-amber-400"
            />
          </Section>

          <Section step={3} title="Cách thanh toán">
            <div className="space-y-2.5">
              {PAYMENTS.map(({ method, icon: Icon, text }) => (
                <RadioCard key={method} name="payment" checked={options.paymentMethod === method} onSelect={() => set('paymentMethod', method)}>
                  <span className="font-extrabold text-slate-900 flex items-center gap-1.5"><Icon className="w-4 h-4 text-sky-600" /> {PAYMENT_LABEL[method]}</span>
                  <span className="block text-slate-500 mt-0.5">{text}</span>
                </RadioCard>
              ))}
            </div>
            {options.paymentMethod !== 'COD' && (
              <p className="text-slate-500">Đơn trả trước được giữ hàng 15 phút để bạn thanh toán; quá hạn thì đơn tự hủy.</p>
            )}
          </Section>
        </div>

        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-28">
          <VoucherBox voucher={voucher} />
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h2 className="font-black text-slate-900 border-b border-slate-100 pb-2">Sản phẩm ({count})</h2>
            <ul className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
              {items.map(item => (
                <li key={`${item.product.id}|${item.selectedVariant ?? ''}`} className="flex items-center gap-2">
                  <span className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden shrink-0 relative">
                    <ProductImage src={item.product.image} alt="" sizes="40px" category={item.product.category} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-slate-800 truncate">{item.product.title}</span>
                    <span className="block text-slate-500 text-[11px]">{item.selectedVariant && `${item.selectedVariant} · `}x{item.quantity}</span>
                  </span>
                  <span className="font-bold text-slate-900 shrink-0">{formatVND(effectiveUnitPrice(item.product, item.selectedVariant) * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <PriceSummary pricing={voucher.pricing} voucherCode={voucher.applied?.code} />
            <button
              type="button"
              onClick={submit}
              disabled={placing || blocked}
              className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl shadow-md cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {placing ? 'Đang đặt hàng...' : currentUser
                ? <><CheckCircle2 className="w-4 h-4 stroke-[3]" /> Đặt hàng</>
                : <><Lock className="w-4 h-4" /> Đăng nhập để đặt hàng</>}
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Đặt hàng là bạn đồng ý với <Link href={routes.help('quy-che')} className="text-[#007185] hover:underline">quy chế của sàn</Link>.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
      <h2 className="text-base font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
        <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center text-xs">{step}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
