import { Suspense } from 'react';
import { PageLoading } from '@/components/marketplace/StoreFrame';
import { ProductView } from './product-view';

// Danh mục nằm ở client (đồng bộ từ core), slug chỉ biết lúc chạy nên phần đọc params nằm trong <Suspense>.
export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ProductView params={params} />
    </Suspense>
  );
}
