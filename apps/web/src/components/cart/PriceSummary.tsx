import React from 'react';
import type { CheckoutPricing } from '@nextshop/contracts';
import { formatVND } from '@/utils/format';

/** Bảng tính tiền: tiền hàng, phí vận chuyển, giảm giá, tổng cộng. */
export function PriceSummary({ pricing, voucherCode }: { pricing: CheckoutPricing; voucherCode?: string }) {
  const shops = pricing.shops.length;
  return (
    <dl className="space-y-2 text-xs">
      <Row label="Tiền hàng" value={formatVND(pricing.subtotal)} />
      <Row label={`Phí vận chuyển${shops > 1 ? ` (${shops} gian hàng)` : ''}`} value={formatVND(pricing.shippingFee)} />
      {pricing.discount > 0 && <Row label={`Mã ${voucherCode}`} value={`-${formatVND(pricing.discount)}`} className="text-emerald-700 font-bold" />}
      {pricing.shippingDiscount > 0 && (
        <Row label={`Giảm phí vận chuyển (${voucherCode})`} value={`-${formatVND(pricing.shippingDiscount)}`} className="text-emerald-700 font-bold" />
      )}
      <div className="flex justify-between gap-2 text-base font-black text-rose-700 border-t border-slate-200 pt-2">
        <dt>Tổng thanh toán</dt>
        <dd data-testid="cart-total">{formatVND(pricing.total)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, value, className = 'text-slate-600' }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex justify-between gap-2 ${className}`}>
      <dt>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
