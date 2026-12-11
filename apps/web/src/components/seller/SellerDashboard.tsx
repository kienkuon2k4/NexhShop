'use client';

import React, { Activity, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, LayoutDashboard, Megaphone, MessageCircle, Package, PlusCircle, ShoppingBag, Star, Store } from 'lucide-react';
import { ShopChatInbox } from '@/components/chat/ShopChatInbox';
import { SELLER_TABS, pick, replaceQuery, routes, type SellerTab } from '@/components/marketplace/routes';
import { useChat } from '@/context/ChatContext';
import { useCoreOrders } from '@/lib/use-core-orders';
import { useSellerCatalog } from '@/lib/use-seller-catalog';
import type { User } from '@/types';
import { shopRating } from '@/utils/seller-stats';
import { unreadOf } from '@/utils/shop-chat';
import { MarketingTab } from './MarketingTab';
import { OrdersTab } from './OrdersTab';
import { OverviewTab } from './OverviewTab';
import { ProductForm } from './ProductForm';
import { ProductsTab } from './ProductsTab';
import { ReviewsTab } from './ReviewsTab';
import { ShopProfileTab } from './ShopProfileTab';

const TABS: Record<SellerTab, { label: string; icon: typeof Package }> = {
  overview: { label: 'Tổng quan', icon: LayoutDashboard },
  products: { label: 'Sản phẩm', icon: Package },
  add: { label: 'Đăng sản phẩm', icon: PlusCircle },
  orders: { label: 'Đơn hàng', icon: ShoppingBag },
  chats: { label: 'Tin nhắn', icon: MessageCircle },
  reviews: { label: 'Đánh giá', icon: Star },
  marketing: { label: 'Khuyến mãi', icon: Megaphone },
  shop: { label: 'Gian hàng', icon: Store },
};

const openTab = (tab: SellerTab) => replaceQuery({ tab: tab === 'overview' ? undefined : tab, subtab: undefined });

/** Kênh người bán của `user`; tab đang mở nằm trên URL (?tab=). */
export function SellerDashboard({ user }: { user: User }) {
  const tab = pick(SELLER_TABS, useSearchParams().get('tab')) ?? 'overview';
  const catalog = useSellerCatalog(user.id);
  const { shopChats } = useChat();
  const { orders, ready, loadedAt, replaceOrder } = useCoreOrders('/seller/orders');
  // Đổi key để form đăng sản phẩm trở lại trống sau khi đăng xong.
  const [formKey, setFormKey] = useState(0);

  const shopName = user.shopInfo?.shopName ?? user.name;
  const rating = shopRating(catalog.products);
  const counts: Partial<Record<SellerTab, number>> = {
    products: catalog.products.length,
    orders: orders.filter(order => order.status === 'PENDING' || order.status === 'PACKING').length,
    chats: unreadOf(shopChats, 'SELLER'),
  };

  const onSaved = () => {
    setFormKey(key => key + 1);
    openTab('products');
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 text-xs">
      <header className="bg-[#1f2735] text-white px-4 py-3 sticky top-0 z-30 border-b border-slate-700">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0"><Store className="w-4 h-4" /></span>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm truncate">{shopName}</h1>
              <p className="text-slate-300 text-[11px]">
                Kênh người bán{rating.count > 0 && <> · <strong className="text-amber-400">{rating.average} ★</strong> ({rating.count} đánh giá)</>}
              </p>
            </div>
          </div>
          <Link href={routes.home()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 font-bold shrink-0">
            <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Về trang mua sắm</span>
          </Link>
        </div>
      </header>

      {/* Chừa chỗ cuối trang để nút hỗ trợ ở góc không che nội dung. */}
      <div className="max-w-[1400px] w-full mx-auto px-3 sm:px-4 pt-5 pb-20 space-y-4">
        <nav aria-label="Mục quản lý gian hàng" className="bg-white rounded-xl border border-slate-200 shadow-sm p-1.5 flex gap-2 overflow-x-auto">
          {SELLER_TABS.map(id => {
            const { label, icon: Icon } = TABS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => openTab(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-bold cursor-pointer shrink-0 ${
                  tab === id ? 'bg-[#273142] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 text-amber-400" />
                <span>{label}{!!counts[id] && ` (${counts[id]})`}</span>
              </button>
            );
          })}
        </nav>

        <main className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">
          {tab === 'overview' && <OverviewTab orders={orders} ready={ready} loadedAt={loadedAt} catalog={catalog} onOpenTab={openTab} />}
          {tab === 'products' && <ProductsTab catalog={catalog} shopName={shopName} onAdd={() => openTab('add')} />}
          {/* Ẩn chứ không gỡ: sang tab khác rồi quay lại vẫn còn chữ đang gõ. */}
          <Activity mode={tab === 'add' ? 'visible' : 'hidden'}>
            <div className="max-w-2xl mx-auto space-y-4">
              <h2 className="font-black text-base">Đăng sản phẩm mới</h2>
              <ProductForm key={formKey} shopName={shopName} save={catalog.save} onSaved={onSaved} onCancel={() => openTab('products')} />
            </div>
          </Activity>
          {tab === 'orders' && <OrdersTab orders={orders} ready={ready} replaceOrder={replaceOrder} />}
          {tab === 'chats' && <div className="space-y-4"><h2 className="font-black text-base">Tin nhắn của người mua</h2><ShopChatInbox side="SELLER" /></div>}
          {tab === 'reviews' && <ReviewsTab shopName={shopName} />}
          {tab === 'marketing' && <MarketingTab catalog={catalog} />}
          {tab === 'shop' && <ShopProfileTab />}
        </main>
      </div>
    </div>
  );
}
