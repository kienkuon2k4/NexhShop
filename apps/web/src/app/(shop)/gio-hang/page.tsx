import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { CartPageView } from './cart-view';

// Giỏ hàng tạo mã tham chiếu QR từ giờ hiện tại (Date.now) khi render, nên phần này không được prerender.
export default function CartPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <CartPageView />
    </Suspense>
  );
}
