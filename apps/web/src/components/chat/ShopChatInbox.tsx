'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import type { ShopChatSide } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { useChat } from '@/context/ChatContext';
import { formatEventTime } from '@/utils/order-ops';
import { unreadLabel } from '@/utils/shop-chat';
import { ShopChatThread } from './ShopChatThread';

/** Hộp tin nhắn: danh sách cuộc trò chuyện bên trái, nội dung bên phải (điện thoại: mở từng phần). */
export function ShopChatInbox({ side }: { side: ShopChatSide }) {
  const { shopChats, shopChatsReady } = useChat();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (!shopChatsReady) return <ContentLoading label="Đang tải tin nhắn..." />;

  const chats = shopChats.filter(chat => chat.side === side);
  const selected = chats.find(chat => chat.id === selectedId);

  if (!chats.length) {
    return (
      <p className="p-10 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
        <MessageCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
        {side === 'BUYER' ? 'Chưa có tin nhắn. Bấm “Nhắn shop” ở trang sản phẩm hoặc gian hàng để hỏi.' : 'Chưa có người mua nào nhắn cho shop.'}
      </p>
    );
  }

  return (
    <div className="flex gap-4 h-[60vh] min-h-96 max-h-[640px]">
      <ul aria-label="Cuộc trò chuyện" className={`w-full md:w-72 lg:w-80 shrink-0 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl ${selected ? 'hidden md:block' : ''}`}>
        {chats.map(chat => (
          <li key={chat.id}>
            <button type="button" onClick={() => setSelectedId(chat.id)} aria-current={chat.id === selectedId} className={`w-full p-3 text-left cursor-pointer ${chat.id === selectedId ? 'bg-amber-50' : 'hover:bg-slate-50'}`}>
              <span className="flex items-center justify-between gap-2">
                <strong className="truncate">{chat.other.name}</strong>
                {chat.unread > 0
                  ? <span className="px-1.5 rounded-full bg-rose-600 text-white font-bold text-[10px] shrink-0">{unreadLabel(chat.unread)}<span className="sr-only"> tin chưa đọc</span></span>
                  : <span className="text-slate-500 text-[10px] shrink-0">{formatEventTime(chat.lastMessage.at)}</span>}
              </span>
              <span className={`block truncate ${chat.unread ? 'font-bold text-slate-900' : 'text-slate-500'}`}>{chat.lastMessage.sender === side && 'Bạn: '}{chat.lastMessage.text}</span>
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <section aria-label={`Trò chuyện với ${selected.other.name}`} className="flex-1 min-w-0 flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-white">
          <header className="p-3 border-b border-slate-200 flex items-center gap-2">
            <button type="button" onClick={() => setSelectedId(null)} aria-label="Về danh sách tin nhắn" className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
            <h3 className="font-black truncate">{selected.other.name}</h3>
            {side === 'BUYER' && <Link href={routes.shop(selected.other.id)} className="ml-auto px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold shrink-0">Xem shop</Link>}
          </header>
          <ShopChatThread key={selected.id} side={side} otherId={selected.other.id} chat={selected} />
        </section>
      ) : (
        <p className="hidden md:flex flex-1 items-center justify-center p-8 text-slate-500 border border-slate-200 rounded-xl">Chọn một cuộc trò chuyện để xem và trả lời.</p>
      )}
    </div>
  );
}
