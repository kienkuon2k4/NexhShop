'use client';

import React from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';
import { useChat } from '@/context/ChatContext';
import { ShopChatThread } from './ShopChatThread';

/** Khung chat với shop ở góc dưới bên phải (thay chỗ nút hỗ trợ khi đang mở). */
export function ShopChatPopup() {
  const { shopPopup, closeShopChat, shopChats } = useChat();
  if (!shopPopup) return null;
  const { sellerId, shopName, product, draft } = shopPopup;
  const chat = shopChats.find(item => item.side === 'BUYER' && item.other.id === sellerId);

  return (
    <section aria-label={`Trò chuyện với ${shopName}`} className="fixed bottom-3 sm:bottom-5 right-3 sm:right-5 z-50 text-xs w-[calc(100vw-24px)] sm:w-[380px] h-[520px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
      <header className="bg-[#273142] text-white px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-extrabold text-sm truncate">{shopName}</h2>
          <Link href={routes.buyer('chats')} onClick={closeShopChat} className="text-[11px] text-slate-300 hover:underline">Xem mọi tin nhắn</Link>
        </div>
        <button type="button" onClick={closeShopChat} aria-label="Đóng khung chat" className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0">
          <X className="w-4 h-4" />
        </button>
      </header>
      <ShopChatThread key={`${sellerId}|${product?.id ?? ''}|${draft ?? ''}`} side="BUYER" otherId={sellerId} chat={chat} product={product} draft={draft} />
    </section>
  );
}
