import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CartPage } from '@/components/cart/CartPage';
import { ContentLoading } from '@/components/marketplace/StoreFrame';

export const metadata: Metadata = { title: 'Giỏ hàng', robots: { index: false } };

// Bước đang xem (?buoc) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={<ContentLoading label="Đang tải giỏ hàng..." />}>
      <CartPage />
    </Suspense>
  );
}
