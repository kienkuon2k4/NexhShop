'use client';

import { useCallback, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AccessDeniedView } from '@/components/auth/AccessDeniedView';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { PageLoading, ShopSupportPopup, StoreFrame } from '@/components/marketplace/StoreFrame';
import {
  SELLER_SUBTABS, SELLER_TABS, pick, replaceQuery, routes, type SellerSubTab, type SellerTab,
} from '@/components/marketplace/routes';
import { SellerDashboard } from '@/components/seller/SellerDashboard';
import { useAuth } from '@/context/AuthContext';

// Chỉ tài khoản SELLER (đã có shop được duyệt) vào được kênh người bán.
export function SellerView() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = pick(SELLER_TABS, params.get('tab')) ?? 'overview';
  const subTab = pick(SELLER_SUBTABS, params.get('subtab')) ?? 'boost';
  const { currentUser, isAuthLoaded, pendingShops } = useAuth();
  const shop = useMarketplace();

  // Ô phụ (subtab) chỉ có nghĩa trong tab marketing.
  const onTabChange = useCallback((next: SellerTab) => {
    replaceQuery({ tab: next, subtab: next === 'marketing' ? new URLSearchParams(window.location.search).get('subtab') ?? undefined : undefined });
  }, []);
  const onSubTabChange = useCallback((next: SellerSubTab) => {
    if (new URLSearchParams(window.location.search).get('tab') === 'marketing') replaceQuery({ subtab: next });
  }, []);

  useEffect(() => {
    if (isAuthLoaded && !currentUser) router.replace(routes.home());
  }, [isAuthLoaded, currentUser, router]);

  if (!isAuthLoaded || !currentUser) return <PageLoading label="Đang tải Kênh Người Bán..." dark />;

  if (currentUser.role !== 'SELLER') {
    const myPendingShop = pendingShops.find(s => s.userEmail === currentUser.email && s.status === 'PENDING');
    return (
      <StoreFrame bare>
        <AccessDeniedView
          type={myPendingShop ? 'seller_pending' : 'seller_required'}
          onBackToMarketplace={() => router.push(routes.home())}
          onOpenLogin={() => shop.openLogin({
            requiredRole: 'ADMIN',
            message: 'Vui lòng đăng nhập với tài khoản Quản Trị Viên để thẩm định và phê duyệt hồ sơ này.',
          })}
          onOpenRegisterSeller={shop.openBecomeSeller}
        />
      </StoreFrame>
    );
  }

  const shopName = currentUser.shopInfo?.shopName || 'Gia Dụng Thông Minh Việt';
  const ownsProduct = (p: { sellerId?: string; shopName?: string; brand?: string }) =>
    p.sellerId ? p.sellerId === currentUser.id : p.shopName ? p.shopName === shopName : p.brand === shopName;
  const pendingProducts = shop.moderationEntries.flatMap(entry => {
    if (entry.kind !== 'product' || entry.status !== 'pending') return [];
    const ownerId = entry.submittedBySellerId ?? entry.product.sellerId;
    return (ownerId ? ownerId === currentUser.id : (entry.product.shopName === shopName || entry.product.brand === shopName))
      ? [entry] : [];
  });

  return (
    <>
      <SellerDashboard
        shopName={shopName}
        products={shop.productsList.filter(ownsProduct)}
        pendingProducts={pendingProducts}
        onSubmitProduct={shop.submitProduct}
        onUpdateProduct={shop.updateProduct}
        onAdjustStock={shop.adjustStock}
        onSetLowStockThreshold={shop.setLowStockThreshold}
        onDeleteProduct={shop.deleteProduct}
        onCatalogChanged={shop.refreshCatalog}
        onBackToMarketplace={() => router.push(routes.home())}
        initialTab={tab}
        onTabChange={onTabChange}
        initialSubTab={subTab}
        onSubTabChange={onSubTabChange}
      />
      <ShopSupportPopup />
    </>
  );
}
