'use client';

import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { useAuth } from '@/context/AuthContext';
import { useChat, type ShopChatTarget } from '@/context/ChatContext';

/** Nút mở khung chat với shop; chủ shop không thấy nút này ở gian hàng của mình. */
export function ChatShopButton({ className, ...target }: ShopChatTarget & { className: string }) {
  const { currentUser } = useAuth();
  const { openLogin } = useMarketplace();
  const { openShopChat } = useChat();
  if (currentUser?.id === target.sellerId) return null;
  return (
    <button type="button" onClick={() => (currentUser ? openShopChat(target) : openLogin('Đăng nhập để nhắn cho gian hàng.'))}
      className={`flex items-center justify-center gap-1.5 font-bold cursor-pointer ${className}`}>
      <MessageCircle className="w-3.5 h-3.5" /> Nhắn shop
    </button>
  );
}
