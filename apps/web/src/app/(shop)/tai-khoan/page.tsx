import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { BuyerView } from './buyer-view';

// Tab đang mở (?tab) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function BuyerPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <BuyerView />
    </Suspense>
  );
}
