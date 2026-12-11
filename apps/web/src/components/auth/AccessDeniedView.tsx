'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, LogIn, ShieldAlert, Store } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';

const PRIMARY = 'px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center justify-center gap-2 cursor-pointer';
const SECONDARY = 'px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center gap-2 cursor-pointer';

/** Màn hình thay cho kênh người bán hoặc cổng quản trị khi tài khoản đang dùng không vào được. */
export function AccessDeniedView({ area }: { area: 'seller' | 'admin' }) {
  const { currentUser, pendingShops } = useAuth();
  const { openLogin, openBecomeSeller } = useMarketplace();
  // Hồ sơ của mình: đang chờ duyệt, hoặc gần nhất.
  const application = pendingShops.find(item => item.userEmail === currentUser?.email);

  const homeLink = <Link href={routes.home()} className={SECONDARY}>Về trang mua sắm</Link>;
  const registerButton = (
    <button type="button" onClick={openBecomeSeller} className={PRIMARY}>
      <Store className="w-4 h-4" /> {application ? 'Gửi hồ sơ mới' : 'Đăng ký mở gian hàng'}
    </button>
  );

  if (area === 'admin' || currentUser?.role === 'ADMIN') {
    return area === 'admin' ? (
      <Card icon={<ShieldAlert className="w-8 h-8 text-rose-600" />} title="Trang này dành cho quản trị viên"
        text={`Tài khoản ${currentUser?.email} không có quyền quản trị.`}>
        <button type="button" onClick={() => openLogin()} className={PRIMARY}><LogIn className="w-4 h-4" /> Đăng nhập tài khoản khác</button>
        {homeLink}
      </Card>
    ) : (
      <Card icon={<Store className="w-8 h-8 text-amber-600" />} title="Tài khoản quản trị không có gian hàng"
        text="Kênh người bán chỉ dành cho tài khoản đã mở gian hàng.">
        <Link href={routes.admin()} className={PRIMARY}>Vào cổng quản trị</Link>
        {homeLink}
      </Card>
    );
  }

  if (application?.status === 'PENDING') {
    return (
      <Card icon={<Clock className="w-8 h-8 text-amber-600" />} title="Hồ sơ mở gian hàng đang chờ duyệt"
        text="Khi quản trị viên duyệt, kênh người bán sẽ tự mở ra ở trang này.">
        <dl className="w-full grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left">
          {[
            ['Tên gian hàng', application.shopName],
            ['Ngày gửi', application.createdAt],
            ['Điện thoại', application.phone],
            ['Địa chỉ lấy hàng', application.address],
          ].map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-semibold text-slate-900 break-words">{value}</dd>
            </React.Fragment>
          ))}
        </dl>
        {homeLink}
      </Card>
    );
  }

  if (application?.status === 'REJECTED') {
    return (
      <Card icon={<ShieldAlert className="w-8 h-8 text-rose-600" />} title="Hồ sơ mở gian hàng bị từ chối"
        text={`Lý do: ${application.rejectReason || 'quản trị viên không nêu lý do'}. Bạn có thể sửa thông tin và gửi lại.`}>
        {registerButton}
        {homeLink}
      </Card>
    );
  }

  return (
    <Card icon={<Store className="w-8 h-8 text-amber-600" />} title="Bạn chưa có gian hàng"
      text="Gửi hồ sơ mở gian hàng để bán trên NextShop. Mở gian hàng miễn phí, phí sàn chỉ tính trên đơn bán được.">
      {registerButton}
      <Link href={routes.help('ban-hang')} className={SECONDARY}>Xem hướng dẫn bán hàng</Link>
    </Card>
  );
}

function Card({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4 text-xs">
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 space-y-5 text-center">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto">{icon}</div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-black text-slate-900">{title}</h1>
          <p className="text-slate-600 leading-relaxed">{text}</p>
        </div>
        <div className="flex flex-wrap gap-3 justify-center">{children}</div>
      </div>
    </div>
  );
}
