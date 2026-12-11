'use client';

import React, { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Heart, MapPin, MessageCircle, Package, User as UserIcon } from 'lucide-react';
import { ShopChatInbox } from '@/components/chat/ShopChatInbox';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { BUYER_TABS, pick, replaceQuery, routes, type BuyerTab } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { unreadOf } from '@/utils/shop-chat';
import { AddressesTab } from './AddressesTab';
import { OrdersTab } from './OrdersTab';
import { ProfileTab } from './ProfileTab';
import { WishlistTab } from './WishlistTab';

/** Trang tài khoản người mua; tab đang mở nằm trên URL (?tab=). */
export function BuyerDashboard() {
  const router = useRouter();
  const requested = pick(BUYER_TABS, useSearchParams().get('tab'));
  // Link cũ ?tab=settings mở tab hồ sơ.
  const tab: BuyerTab = requested === 'settings' ? 'profile' : requested ?? 'orders';
  const { currentUser, sessionUserId, buyerOrders, addresses } = useAuth();
  const { wishlist } = useMarketplace();
  const unreadChats = unreadOf(useChat().shopChats, 'BUYER');

  // Chưa đăng nhập (hoặc vừa đăng xuất) thì về trang chủ.
  useEffect(() => {
    if (sessionUserId === null) router.replace(routes.home());
  }, [sessionUserId, router]);

  if (!currentUser) return <ContentLoading />;

  const tabs: { id: BuyerTab; label: string; icon: typeof Package }[] = [
    { id: 'orders', label: `Đơn mua (${buyerOrders.length})`, icon: Package },
    { id: 'chats', label: `Tin nhắn${unreadChats ? ` (${unreadChats})` : ''}`, icon: MessageCircle },
    { id: 'wishlist', label: `Yêu thích (${wishlist.count})`, icon: Heart },
    { id: 'addresses', label: `Sổ địa chỉ (${addresses.length})`, icon: MapPin },
    { id: 'profile', label: 'Hồ sơ & bảo mật', icon: UserIcon },
  ];

  return (
    <div className="space-y-5 text-xs">
      <header className="bg-[#273142] text-white p-5 rounded-2xl shadow-sm flex items-center gap-4">
        <span className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 text-slate-950 font-black text-2xl flex items-center justify-center shrink-0">
          {currentUser.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-black truncate">{currentUser.name}</h1>
          <p className="text-slate-300 mt-0.5 truncate">{[currentUser.email, currentUser.phone].filter(Boolean).join(' · ')}</p>
        </div>
      </header>

      <nav aria-label="Mục tài khoản" className="bg-white rounded-xl border border-slate-200 shadow-sm p-1.5 flex gap-2 overflow-x-auto">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => replaceQuery({ tab: id })}
            aria-current={tab === id ? 'page' : undefined}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-bold cursor-pointer shrink-0 ${
              tab === id ? 'bg-[#273142] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Icon className="w-4 h-4 text-amber-400" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {tab === 'orders' && <OrdersTab />}
      {tab === 'chats' && <section aria-label="Tin nhắn" className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4"><ShopChatInbox side="BUYER" /></section>}
      {tab === 'wishlist' && <WishlistTab />}
      {tab === 'addresses' && <AddressesTab />}
      {tab === 'profile' && <ProfileTab key={currentUser.id} user={currentUser} />}
    </div>
  );
}
