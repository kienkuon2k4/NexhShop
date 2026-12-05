'use client';

import { useCallback, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BuyerDashboard } from '@/components/buyer/BuyerDashboard';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { PageLoading, StoreFrame } from '@/components/marketplace/StoreFrame';
import { BUYER_TABS, pick, replaceQuery, routes, type BuyerTab } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';

export function BuyerView() {
  const router = useRouter();
  const tab = pick(BUYER_TABS, useSearchParams().get('tab')) ?? 'orders';
  const { currentUser, isAuthLoaded } = useAuth();
  const shop = useMarketplace();
  const onTabChange = useCallback((next: BuyerTab) => replaceQuery({ tab: next }), []);

  // Chưa đăng nhập (hoặc vừa đăng xuất) thì về trang chủ.
  useEffect(() => {
    if (isAuthLoaded && !currentUser) router.replace(routes.home());
  }, [isAuthLoaded, currentUser, router]);

  if (!currentUser) return <PageLoading />;

  return (
    <StoreFrame>
      <BuyerDashboard
        initialTab={tab}
        onTabChange={onTabChange}
        onBackToShopping={() => router.push(routes.home())}
        onAddReview={shop.addReview}
        productsList={shop.productsList}
        onReOrder={order => {
          order.items.forEach(item => shop.addToCart(item.product, item.quantity));
          router.push(routes.cart);
        }}
      />
    </StoreFrame>
  );
}
