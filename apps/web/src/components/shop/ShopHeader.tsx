import React from 'react';
import { BadgeCheck, Store } from 'lucide-react';
import { ChatShopButton } from '@/components/chat/ChatShopButton';
import { SHOP_CATEGORY_LABELS, type PublicShopDto } from '@nextshop/contracts';

/** Tên, giới thiệu và số liệu của gian hàng. */
export function ShopHeader({ shop }: { shop: PublicShopDto }) {
  const facts: [string, string][] = [
    ['Sản phẩm đang bán', String(shop.productCount)],
    ['Đã bán', String(shop.soldCount)],
    ['Đánh giá', shop.rating === null ? 'Chưa có' : `${shop.rating}/5 ★ (${shop.reviewsCount})`],
    ['Ngành hàng', SHOP_CATEGORY_LABELS[shop.category] ?? shop.category],
    ['Giờ làm việc', `${shop.openTime} - ${shop.closeTime}`],
    ['Tham gia từ', new Date(shop.joinedAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', month: '2-digit', year: 'numeric' })],
  ];
  return (
    <header className="bg-[#273142] text-white p-5 rounded-2xl shadow-sm space-y-4 text-xs">
      <div className="flex flex-wrap sm:flex-nowrap items-start gap-4">
        <span className="w-14 h-14 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0"><Store className="w-7 h-7" /></span>
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-xl font-black break-words">{shop.shopName}</h1>
          {shop.isMall && <p className="text-emerald-300 font-bold flex items-center gap-1"><BadgeCheck className="w-4 h-4" /> Gian hàng chính hãng</p>}
          {shop.description && <p className="text-slate-200 leading-relaxed whitespace-pre-line break-words max-w-3xl">{shop.description}</p>}
        </div>
        <ChatShopButton sellerId={shop.sellerId} shopName={shop.shopName} className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 w-full sm:w-auto shrink-0" />
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-t border-white/15 pt-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-300">{label}</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
