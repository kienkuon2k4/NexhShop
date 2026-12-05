import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { HomeView } from './home-view';

// Bộ lọc ngành hàng (?cat) và từ khóa (?q) đọc từ URL nên phần nội dung nằm trong <Suspense>.
export default function HomePage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <HomeView />
    </Suspense>
  );
}
