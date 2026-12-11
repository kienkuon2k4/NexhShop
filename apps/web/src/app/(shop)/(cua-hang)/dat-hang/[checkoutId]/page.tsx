import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PlacedOrders } from '@/components/cart/PlacedOrders';
import { ContentLoading } from '@/components/marketplace/StoreFrame';

export const metadata: Metadata = { title: 'Kết quả đặt hàng', robots: { index: false } };

type Props = { params: Promise<{ checkoutId: string }> };

export default function PlacedOrdersPage({ params }: Props) {
  return (
    <Suspense fallback={<ContentLoading label="Đang tải đơn hàng..." />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  return <PlacedOrders checkoutId={(await params).checkoutId} />;
}
