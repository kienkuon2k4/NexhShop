'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Heart, LogIn, LogOut, MessageCircle, Package, Settings, ShieldAlert, Store, User as UserIcon } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { routes } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { unreadLabel, unreadOf } from '@/utils/shop-chat';

const ROLE_LABELS = { ADMIN: 'Quản trị viên', SELLER: 'Người bán', CUSTOMER: 'Tài khoản' };
const rowClass = 'w-full text-left px-3 py-2 rounded-xl font-bold hover:bg-slate-100 flex items-center justify-between gap-2 cursor-pointer transition';

/** Nút tài khoản trên header và menu mở ra khi bấm. */
export function AccountMenu({ variant }: { variant: 'desktop' | 'mobile' }) {
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      {variant === 'mobile' ? (
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          aria-label="Tài khoản"
          className="w-8 h-8 rounded-xl bg-slate-700/80 flex items-center justify-center text-amber-400 cursor-pointer active:scale-95"
        >
          <UserIcon className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          aria-label="Tài khoản"
          className="flex items-center gap-2 px-3 py-1.5 md:py-2 rounded-xl header-chip cursor-pointer transition"
        >
          <span className="w-6 h-6 rounded-full bg-slate-700 flex items-center justify-center text-amber-400">
            <UserIcon className="w-3.5 h-3.5" />
          </span>
          <span className="text-left hidden lg:block leading-tight">
            <span className="block text-[10px] text-slate-400">{ROLE_LABELS[currentUser?.role ?? 'CUSTOMER']}</span>
            <span className="font-bold text-white text-xs flex items-center gap-1">
              {currentUser ? currentUser.name : 'Đăng nhập'}
              <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
            </span>
          </span>
        </button>
      )}
      {open && <Menu onClose={() => setOpen(false)} />}
    </div>
  );
}

function Menu({ onClose }: { onClose: () => void }) {
  const { currentUser, logout, addresses, buyerOrders } = useAuth();
  const shop = useMarketplace();
  const { shopChats } = useChat();
  const unreadChats = unreadOf(shopChats, 'BUYER');
  const unreadShopChats = unreadOf(shopChats, 'SELLER');
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <div className="absolute right-0 mt-2 w-64 bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-2.5 z-50 text-xs">
      {!currentUser ? (
        <div className="p-2 space-y-2">
          <p className="text-slate-500 text-[11px]">Đăng nhập để theo dõi đơn hàng, lưu sản phẩm yêu thích và quản lý gian hàng</p>
          <button
            type="button"
            onClick={run(() => shop.openLogin())}
            className="w-full py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập ngay</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <div className="font-extrabold text-slate-900 text-sm">{currentUser.name}</div>
            <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
            {currentUser.role !== 'CUSTOMER' && (
              <span className={`mt-1.5 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                currentUser.role === 'ADMIN' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
              }`}>
                {currentUser.role === 'ADMIN' ? 'Quyền: Quản Trị Sàn' : 'Quyền: Shop Bán Hàng'}
              </span>
            )}
          </div>

          <div className="border-t border-slate-100 pt-2 space-y-1">
            <Link href={routes.buyer('orders')} onClick={onClose} className={`${rowClass} text-slate-800`}>
              <span className="flex items-center gap-2"><Package className="w-4 h-4 text-amber-500" /> Đơn mua của tôi</span>
              <span className="text-[10px] font-black bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">{buyerOrders.length} đơn</span>
            </Link>
            <Link href={routes.buyer('chats')} onClick={onClose} className={`${rowClass} text-slate-800`}>
              <span className="flex items-center gap-2"><MessageCircle className="w-4 h-4 text-sky-600" /> Tin nhắn với shop</span>
              {unreadChats > 0 && <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full">{unreadLabel(unreadChats)} mới</span>}
            </Link>
            <Link href={routes.buyer('wishlist')} onClick={onClose} className={`${rowClass} text-slate-800`}>
              <span className="flex items-center gap-2"><Heart className="w-4 h-4 text-rose-500" /> Sản phẩm yêu thích</span>
              <span className="text-[10px] font-black bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">{shop.wishlist.count}</span>
            </Link>
            <Link href={routes.buyer('settings')} onClick={onClose} className={`${rowClass} text-slate-800`}>
              <span className="flex items-center gap-2"><Settings className="w-4 h-4 text-slate-600" /> Cài đặt tài khoản</span>
              <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">{addresses.length} địa chỉ</span>
            </Link>
            {currentUser.role === 'ADMIN' && (
              <Link href={routes.admin()} onClick={onClose} className={`${rowClass} text-rose-700`}>
                <span className="flex items-center gap-2"><ShieldAlert className="w-4 h-4" /> Vào Cổng Quản Trị Sàn</span>
              </Link>
            )}
            {currentUser.role === 'SELLER' && (
              <Link href={routes.seller()} onClick={onClose} className={`${rowClass} text-amber-800`}>
                <span className="flex items-center gap-2"><Store className="w-4 h-4" /> Vào Kênh Người Bán</span>
                {unreadShopChats > 0 && <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full">{unreadLabel(unreadShopChats)} tin mới</span>}
              </Link>
            )}
            {currentUser.role === 'CUSTOMER' && (
              <button type="button" onClick={run(shop.openSellerPortal)} className={`${rowClass} text-slate-700`}>
                <span className="flex items-center gap-2"><Store className="w-4 h-4 text-amber-500" /> Đăng ký mở Shop bán hàng</span>
              </button>
            )}
          </div>

          <div className="border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={run(() => void logout())}
              className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất tài khoản</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
