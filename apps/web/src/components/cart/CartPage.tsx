'use client';

import React, { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Package } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { CHECKOUT_STEP, routes } from '@/components/marketplace/routes';
import { cartProblems, pricingLines } from '@/utils/cart-checks';
import { CartStep } from './CartStep';
import { CheckoutStep, DEFAULT_OPTIONS } from './CheckoutStep';
import { useVoucher } from './use-voucher';

const subscribeNever = () => () => {};
/** Giỏ hàng nằm trong trình duyệt: lúc dựng ở server (và lúc ghép trang) chưa biết có gì. */
const useHydrated = () => useSyncExternalStore(subscribeNever, () => true, () => false);

/** Trang giỏ hàng; bước thanh toán là cùng trang với `?buoc=thanh-toan` (nút Quay lại của trình duyệt về giỏ hàng). */
export function CartPage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const { cart, removeFromCart } = useMarketplace();
  const isCheckout = useSearchParams().get(CHECKOUT_STEP.key) === CHECKOUT_STEP.value;
  const voucher = useVoucher(pricingLines(cart.items));
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  // Đặt hàng xong, đang chuyển sang trang kết quả: không hiện thoáng qua "giỏ hàng trống".
  const [leaving, setLeaving] = useState(false);
  // Next giữ nguyên trạng thái của trang khi rời đi: quay lại phải thấy giỏ hàng chứ không phải màn hình chờ.
  useLayoutEffect(() => () => setLeaving(false), []);

  if (!hydrated || leaving) return <ContentLoading label={leaving ? 'Đang mở đơn hàng...' : 'Đang tải giỏ hàng...'} />;
  if (!cart.items.length) {
    if (cart.ready) return <EmptyCart />;
    return <ContentLoading label={cart.failed ? 'Không tải được giỏ hàng, đang thử lại...' : 'Đang tải giỏ hàng...'} />;
  }

  const items = cart.items;
  const problems = cartProblems(items);
  // Đang tải dở (vừa thêm sản phẩm, chưa có giá mới nhất) thì tổng tiền chưa chắc đúng: chưa cho đặt.
  const blocked = !cart.ready || problems.some(Boolean);

  const handlePlaced = (checkoutId: string) => {
    setLeaving(true);
    router.replace(routes.placedOrders(checkoutId));
    // Chỉ bỏ các dòng vừa đặt: thứ vừa thêm ở tab khác vẫn còn trong giỏ.
    for (const item of items) removeFromCart({ productId: item.product.id, variant: item.selectedVariant });
    voucher.remove();
    setOptions(DEFAULT_OPTIONS);
  };

  return isCheckout
    ? <CheckoutStep items={items} blocked={blocked} voucher={voucher} options={options} onOptionsChange={setOptions} onPlaced={handlePlaced} />
    : <CartStep items={items} problems={problems} blocked={blocked} voucher={voucher} />;
}

function EmptyCart() {
  return (
    <div className="bg-white p-10 rounded-2xl border border-slate-200 shadow-sm max-w-md mx-auto text-center space-y-4 my-8">
      <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
        <Package className="w-8 h-8" />
      </div>
      <h1 className="text-xl font-bold text-slate-900">Giỏ hàng của bạn đang trống</h1>
      <p className="text-xs text-slate-500">Thêm sản phẩm bạn thích vào giỏ rồi quay lại đây để đặt hàng.</p>
      <Link href={routes.home()} className="inline-block px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs shadow-sm">
        Xem sản phẩm
      </Link>
    </div>
  );
}
