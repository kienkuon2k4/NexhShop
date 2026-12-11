'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AccessDeniedView } from '@/components/auth/AccessDeniedView';
import { PageLoading, StoreFrame } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { SellerDashboard } from '@/components/seller/SellerDashboard';
import { SupportPopup } from '@/components/support/SupportPopup';
import { useAuth } from '@/context/AuthContext';

// Chỉ tài khoản SELLER (đã có shop được duyệt) vào được kênh người bán.
export function SellerView() {
  const router = useRouter();
  const { currentUser, sessionUserId } = useAuth();

  // Chưa đăng nhập (hoặc vừa đăng xuất) thì về trang chủ.
  useEffect(() => {
    if (sessionUserId === null) router.replace(routes.home());
  }, [sessionUserId, router]);

  if (!currentUser) return <PageLoading label="Đang tải kênh người bán..." dark />;
  if (currentUser.role !== 'SELLER') return <StoreFrame bare><AccessDeniedView area="seller" /></StoreFrame>;
  return (
    <>
      <SellerDashboard key={currentUser.id} user={currentUser} />
      <SupportPopup />
    </>
  );
}
