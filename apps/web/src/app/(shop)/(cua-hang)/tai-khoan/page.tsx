import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BuyerDashboard } from '@/components/buyer/BuyerDashboard';
import { ContentLoading } from '@/components/marketplace/StoreFrame';

export const metadata: Metadata = { title: 'Tài khoản của tôi', robots: { index: false } };

// Tab đang mở (?tab) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function BuyerPage() {
  return (
    <Suspense fallback={<ContentLoading />}>
      <BuyerDashboard />
    </Suspense>
  );
}
