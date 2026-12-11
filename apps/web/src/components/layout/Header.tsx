'use client';

import React from 'react';
import Link from 'next/link';
import { Bolt, Briefcase, Footprints, Headphones, Heart, HelpCircle, MapPin, Menu, MessageCircle, Package, ShieldAlert, ShoppingBag, Store, Utensils } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { unreadLabel, unreadOf } from '@/utils/shop-chat';
import { formatVND } from '@/utils/format';
import { AccountMenu } from './AccountMenu';
import { NotificationBell, useNotifications } from './NotificationBell';
import { SearchBox } from './SearchBox';

const CATEGORIES = [
  { category: 'giadung', label: 'Gia Dụng & Bếp', icon: <Utensils className="w-3.5 h-3.5 text-amber-500" /> },
  { category: 'thoitrang', label: 'Thời Trang', icon: <Footprints className="w-3.5 h-3.5 text-rose-400" /> },
  { category: 'dientu', label: 'Điện Tử', icon: <Headphones className="w-3.5 h-3.5 text-cyan-400" /> },
  { category: 'phukien', label: 'Balo & Phụ Kiện', icon: <Briefcase className="w-3.5 h-3.5 text-amber-600" /> },
];

export function Header() {
  const { currentUser, addresses, buyerOrders } = useAuth();
  const { cart, openBuyer, openSellerPortal } = useMarketplace();
  const notifications = useNotifications(currentUser?.id ?? null);
  const { shopChats } = useChat();
  const unreadChats = unreadOf(shopChats, 'BUYER');
  const unreadShopChats = unreadOf(shopChats, 'SELLER');
  const address = addresses.find(item => item.isDefault) ?? addresses[0];
  const cartBadge = (
    <span className="relative flex items-center">
      <ShoppingBag className="w-4 h-4 text-slate-950" />
      <span className="absolute -top-2.5 -right-2.5 bg-slate-950 text-amber-400 font-black text-[10px] min-w-4 h-4 px-0.5 rounded-full flex items-center justify-center border border-amber-400">
        {cart.count}
      </span>
    </span>
  );

  return (
    <header className="sticky top-0 z-40 shadow-md w-full max-w-full">

      {/* Thanh trên cùng: kênh người bán, quản trị, trợ giúp */}
      <div className="bg-[#1f2735] text-slate-300 text-[11px] px-3 sm:px-6 py-1.5 flex items-center justify-between border-b border-slate-700/50">
        <div className="flex items-center gap-2 sm:gap-4 overflow-hidden">
          <button
            type="button"
            onClick={openSellerPortal}
            className="flex items-center gap-1 text-amber-400 hover:text-amber-300 font-bold transition cursor-pointer shrink-0"
          >
            <Store className="w-3.5 h-3.5" />
            <span>Kênh Người Bán{unreadShopChats > 0 && ` (${unreadLabel(unreadShopChats)} tin mới)`}</span>
          </button>
          {currentUser?.role === 'ADMIN' && (
            <>
              <span className="hidden sm:inline text-slate-600">|</span>
              <Link href={routes.admin()} className="flex items-center gap-1.5 text-rose-400 hover:text-rose-300 font-bold transition shrink-0">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Cổng Quản Trị Sàn</span>
              </Link>
            </>
          )}
        </div>
        <Link href={routes.help()} className="flex items-center gap-1 hover:text-white transition shrink-0">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Trung tâm trợ giúp</span>
        </Link>
      </div>

      {/* Hàng chính: 2 tầng trên mobile, 1 tầng trên PC */}
      <div className="bg-[#273142] text-white px-3 sm:px-6 py-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-4 text-xs">
        <div className="flex items-center justify-between gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <Link href={routes.home()} className="flex items-center gap-2 group" aria-label="NextShop, về trang chủ">
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-amber-400 to-orange-500 flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <Bolt className="w-4 h-4 sm:w-5 sm:h-5 fill-slate-950 text-slate-950" />
              </span>
              <span className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center">
                next<span className="text-amber-400">shop</span>
                <span className="text-[8px] sm:text-[9px] ml-1 px-1.5 py-0.5 rounded-full bg-white/10 text-slate-300 font-bold tracking-widest uppercase border border-white/10">vn</span>
              </span>
            </Link>

            {currentUser && (
              <button
                type="button"
                onClick={() => openBuyer('addresses')}
                className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full header-chip cursor-pointer transition hover:border-amber-400/50 text-[11px] text-slate-300"
                title="Sổ địa chỉ nhận hàng"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                {address ? <span>Giao đến: <strong className="text-white">{address.district || address.ward}, {address.city}</strong></span> : <span>Thêm địa chỉ nhận hàng</span>}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:hidden shrink-0">
            {currentUser && <NotificationBell feed={notifications} variant="mobile" />}
            <AccountMenu variant="mobile" />
            <Link
              href={routes.cart}
              aria-label={`Giỏ hàng, ${cart.count} sản phẩm`}
              className="flex items-center px-2.5 py-1.5 bg-gradient-to-r from-amber-400 to-amber-500 rounded-xl shadow-sm active:scale-95"
            >
              {cartBadge}
            </Link>
          </div>
        </div>

        <SearchBox />

        <div className="hidden sm:flex items-center gap-2.5 md:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => openBuyer('orders')}
            className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl header-chip text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
          >
            <Package className="w-4 h-4 text-amber-400" />
            <span>Đơn Hàng</span>
            {buyerOrders.length > 0 && (
              <span className="px-1.5 bg-amber-400 text-slate-950 font-black rounded-full text-[10px]">{buyerOrders.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => openBuyer('wishlist')}
            className="flex items-center justify-center w-9 h-9 md:h-10 md:w-10 rounded-xl header-chip text-slate-200 hover:text-white transition cursor-pointer"
            title="Sản phẩm yêu thích"
            aria-label="Sản phẩm yêu thích"
          >
            <Heart className="w-4 h-4" />
          </button>
          {currentUser && (
            <Link
              href={routes.buyer('chats')}
              className="relative hidden md:flex items-center justify-center w-10 h-10 rounded-xl header-chip text-slate-200 hover:text-white transition"
              title="Tin nhắn với shop"
              aria-label={unreadChats ? `Tin nhắn, ${unreadChats} chưa đọc` : 'Tin nhắn'}
            >
              <MessageCircle className="w-4 h-4" />
              {unreadChats > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-[#273142]">{unreadLabel(unreadChats)}</span>
              )}
            </Link>
          )}
          {currentUser && <NotificationBell feed={notifications} />}
          <AccountMenu variant="desktop" />
          <Link
            href={routes.cart}
            aria-label={`Giỏ hàng, ${cart.count} sản phẩm`}
            className="flex items-center gap-3 px-3.5 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 rounded-xl transition shadow-md shadow-amber-500/20 active:scale-95"
          >
            {cartBadge}
            <span className="text-xs font-black">{formatVND(cart.total)}</span>
          </Link>
        </div>
      </div>

      {/* Dải ngành hàng */}
      <nav aria-label="Ngành hàng" className="bg-[#1f2735] text-slate-300 px-3 sm:px-6 py-2 flex items-center gap-2 text-xs overflow-x-auto whitespace-nowrap border-t border-slate-700/60 custom-scroll max-w-full">
        <Link href={routes.home()} className="flex items-center gap-1.5 font-bold px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white transition mr-1 shrink-0">
          <Menu className="w-3.5 h-3.5 text-amber-400" />
          <span>Tất cả</span>
        </Link>
        <Link href={routes.home({ category: 'flash' })} className="px-3 py-1 rounded-lg hover:bg-white/10 text-amber-300 font-bold transition flex items-center gap-1.5 shrink-0">
          <Bolt className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span>Flash Deals</span>
        </Link>
        {CATEGORIES.map(({ category, label, icon }) => (
          <Link key={category} href={routes.home({ category })} className="px-3 py-1 rounded-lg hover:bg-white/10 text-slate-200 transition flex items-center gap-1.5 shrink-0">
            {icon}
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </header>
  );
}
