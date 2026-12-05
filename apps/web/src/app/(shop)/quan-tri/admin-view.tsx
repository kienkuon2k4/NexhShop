'use client';

import { useCallback, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { ModerationPanel } from '@/components/admin/ModerationPanel';
import { AccessDeniedView } from '@/components/auth/AccessDeniedView';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { PageLoading, StoreFrame } from '@/components/marketplace/StoreFrame';
import { ADMIN_TABS, pick, replaceQuery, routes, type AdminTab } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';

// Chỉ tài khoản ADMIN vào được Cổng Quản Trị; core vẫn kiểm tra quyền ở mọi API.
export function AdminView() {
  const router = useRouter();
  const tab = pick(ADMIN_TABS, useSearchParams().get('tab')) ?? 'pending';
  const { currentUser, isAuthLoaded } = useAuth();
  const shop = useMarketplace();
  const onTabChange = useCallback((next: AdminTab) => replaceQuery({ tab: next }), []);

  useEffect(() => {
    if (isAuthLoaded && !currentUser) router.replace(routes.home());
  }, [isAuthLoaded, currentUser, router]);

  if (!isAuthLoaded || !currentUser) return <PageLoading label="Đang tải Cổng Quản Trị..." dark />;

  if (currentUser.role !== 'ADMIN') {
    return (
      <StoreFrame bare>
        <AccessDeniedView
          type="admin_forbidden"
          onBackToMarketplace={() => router.push(routes.home())}
          onOpenLogin={() => shop.openLogin({
            requiredRole: 'ADMIN',
            message: 'Vui lòng đăng nhập với tài khoản có quyền Quản Trị Viên để mở Cổng Quản Trị Sàn.',
          })}
          onOpenRegisterSeller={shop.openBecomeSeller}
        />
      </StoreFrame>
    );
  }

  return (
    <AdminDashboard
      onBackToMarketplace={() => router.push(routes.home())}
      initialTab={tab}
      onTabChange={onTabChange}
      moderation={<ModerationPanel entries={shop.moderationEntries} onDecision={shop.decideModeration} />}
      products={shop.productsList}
      onCatalogChanged={shop.refreshCatalog}
    />
  );
}
