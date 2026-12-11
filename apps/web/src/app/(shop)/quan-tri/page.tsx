import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { AdminView } from './admin-view';

export const metadata: Metadata = { title: 'Cổng quản trị', robots: { index: false } };

// Tab đang mở (?tab) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function AdminPage() {
  return (
    <Suspense fallback={<PageLoading label="Đang tải Cổng Quản Trị..." dark />}>
      <AdminView />
    </Suspense>
  );
}
