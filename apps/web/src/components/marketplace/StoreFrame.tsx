'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Clock, ShieldAlert } from 'lucide-react';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { SupportPopup } from '@/components/support/SupportPopup';
import { useAuth } from '@/context/AuthContext';
import { useMarketplace } from './MarketplaceContext';
import { routes } from './routes';

/** Thông báo theo vai trò: quản trị viên có hồ sơ mở shop chờ duyệt, khách có hồ sơ của mình đang chờ. */
function RoleBanners() {
  const router = useRouter();
  const { currentUser, pendingShops } = useAuth();
  const pendingRequestsCount = pendingShops.filter(s => s.status === 'PENDING').length;
  const myPendingShop = pendingShops.find(s => s.userEmail === currentUser?.email && s.status === 'PENDING');

  return (
    <>
      {currentUser?.role === 'ADMIN' && pendingRequestsCount > 0 && (
        <div className="bg-rose-50 border-b border-rose-200 px-3 sm:px-4 py-2 text-xs">
          <div className="max-w-[1500px] w-full mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-rose-800 font-bold">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>[Quản Trị Sàn] Có <strong>{pendingRequestsCount} hồ sơ mở gian hàng mới</strong> đang chờ bạn thẩm định và phê duyệt.</span>
            </span>
            <button
              onClick={() => router.push(routes.admin)}
              className="text-rose-700 hover:text-rose-900 font-extrabold underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Vào duyệt ngay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {currentUser?.role === 'CUSTOMER' && myPendingShop && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-4 py-2 text-xs">
          <div className="max-w-[1500px] w-full mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-amber-900 font-bold">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Hồ sơ mở shop <strong>“{myPendingShop.shopName}”</strong> của bạn đang chờ Ban Quản Trị duyệt.</span>
            </span>
            <button
              onClick={() => router.push(routes.seller)}
              className="text-amber-800 hover:text-amber-950 font-extrabold underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Xem tiến trình</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Khung trang mua sắm: header (giỏ hàng, tìm kiếm, menu tài khoản), thông báo vai trò, nội dung, footer.
 * `bare`: nội dung chiếm toàn bộ bề ngang, không có thông báo vai trò (màn hình từ chối truy cập).
 */
export function StoreFrame({ children, searchQuery = '', bare = false }: {
  children: React.ReactNode;
  searchQuery?: string;
  bare?: boolean;
}) {
  const router = useRouter();
  const shop = useMarketplace();

  return (
    <div className="min-h-screen flex flex-col bg-[#f1f5f9]">
      <Header
        cartCount={shop.cartCount}
        cartTotal={shop.cartTotal}
        onOpenCart={() => router.push(routes.cart)}
        onSelectCategory={shop.selectCategory}
        onSearch={shop.search}
        searchQuery={searchQuery}
        products={shop.productsList}
        onSelectProduct={shop.openProduct}
        onGoHome={() => router.push(routes.home())}
        onNavigate={shop.navigate}
      />
      {bare ? (
        <div className="flex-1">{children}</div>
      ) : (
        <>
          <RoleBanners />
          <div className="flex-1 max-w-[1500px] w-full mx-auto px-3 sm:px-4 md:px-6 py-4 md:py-6">
            {children}
          </div>
        </>
      )}
      <Footer />
      <ShopSupportPopup />
    </div>
  );
}

/** Khung chat hỗ trợ NextCare (trang mua sắm và kênh người bán; cổng quản trị trả lời ở tab Live chat). */
export function ShopSupportPopup() {
  const shop = useMarketplace();
  return <SupportPopup onOpenSellerRegister={shop.openBecomeSeller} onOpenLoginModal={() => shop.openLogin()} />;
}

/** Màn hình chờ khi đang tải phiên đăng nhập hoặc nội dung phụ thuộc URL. */
export function PageLoading({ label = 'Đang tải...', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <div className={`min-h-screen flex items-center justify-center ${dark ? 'bg-[#0f172a] text-white' : 'bg-[#f1f5f9] text-slate-600'}`}>
      <div className="flex items-center gap-3">
        <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-bold">{label}</span>
      </div>
    </div>
  );
}
