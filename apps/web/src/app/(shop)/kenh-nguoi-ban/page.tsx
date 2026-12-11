import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { SellerView } from './seller-view';

export const metadata: Metadata = { title: 'Kênh người bán', robots: { index: false } };

// Tab đang mở (?tab, ?subtab) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function SellerPage() {
  return (
    <Suspense fallback={<PageLoading label="Đang tải Kênh Người Bán..." dark />}>
      <SellerView />
    </Suspense>
  );
}
