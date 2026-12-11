'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { AccessDeniedView } from '@/components/auth/AccessDeniedView';
import { PageLoading, StoreFrame } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';

// Chỉ tài khoản ADMIN vào được cổng quản trị; server vẫn kiểm tra quyền ở mọi API.
export function AdminView() {
  const router = useRouter();
  const { currentUser, sessionUserId } = useAuth();

  // Chưa đăng nhập (hoặc vừa đăng xuất) thì về trang chủ.
  useEffect(() => {
    if (sessionUserId === null) router.replace(routes.home());
  }, [sessionUserId, router]);

  if (!currentUser) return <PageLoading label="Đang tải cổng quản trị..." dark />;
  if (currentUser.role !== 'ADMIN') return <StoreFrame bare><AccessDeniedView area="admin" /></StoreFrame>;
  return <AdminDashboard key={currentUser.id} user={currentUser} />;
}
