import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { SellerView } from './seller-view';

// Tab đang mở (?tab, ?subtab) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function SellerPage() {
  return (
    <Suspense fallback={<PageLoading label="Đang tải Kênh Người Bán..." dark />}>
      <SellerView />
    </Suspense>
  );
}
