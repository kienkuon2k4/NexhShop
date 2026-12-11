'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ShopChatDto, SupportConversationDto } from '@nextshop/contracts';
import { playChime } from '@/lib/chime';
import { coreApi } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useShopChats } from '@/lib/use-shop-chats';
import { useAuth } from './AuthContext';

export interface ChatMessage {
  id: string;
  /** user: người mua hoặc chủ shop; agent: quản trị viên; bot: thông báo của hệ thống. */
  sender: 'user' | 'bot' | 'agent';
  senderName: string;
  text: string;
  time: string;
}

export interface ChatConversation {
  id: string;
  userEmail: string;
  userName: string;
  userRole: 'CUSTOMER' | 'SELLER' | 'ADMIN';
  shopName?: string;
  unreadCountForAdmin: number;
  lastUpdated: string;
  messages: ChatMessage[];
}

/** Khung chat với một shop, mở từ trang sản phẩm, gian hàng hoặc đơn mua. */
export interface ShopChatTarget {
  sellerId: string;
  shopName: string;
  /** Sản phẩm đang xem: đính kèm vào tin nhắn. */
  product?: { id: string; title: string };
  /** Chữ điền sẵn vào ô nhắn. */
  draft?: string;
}

interface ChatContextType {
  /** Mọi hội thoại (chỉ quản trị viên). */
  conversations: ChatConversation[];
  /** Tin nhắn giữa người đang đăng nhập và quản trị viên. */
  myMessages: ChatMessage[];
  /** Gửi tin cho quản trị viên; false: không gửi được (đã báo lỗi). */
  sendMessage: (text: string) => Promise<boolean>;
  /** Quản trị viên trả lời một hội thoại; false: không gửi được (đã báo lỗi). */
  replyAsAdmin: (conversationId: string, text: string) => Promise<boolean>;
  markReadByAdmin: (conversationId: string) => Promise<void>;
  /** Các cuộc trò chuyện người mua - shop của người đang đăng nhập. */
  shopChats: ShopChatDto[];
  shopChatsReady: boolean;
  reloadShopChats: () => Promise<void>;
  /** Khung chat với shop đang mở ở góc màn hình. */
  shopPopup: ShopChatTarget | null;
  openShopChat: (target: ShopChatTarget) => void;
  closeShopChat: () => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

const NO_MESSAGES: ChatMessage[] = [];
/** Hỏi lại định kỳ chỉ khi luồng thời gian thực không kết nối được. */
const FALLBACK_POLL_MS = 10_000;

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

function toUiConversation(dto: SupportConversationDto): ChatConversation {
  return {
    id: dto.id,
    userEmail: dto.userEmail,
    userName: dto.userName,
    userRole: dto.userRole,
    shopName: dto.shopName ?? undefined,
    unreadCountForAdmin: dto.unreadCountForAdmin,
    lastUpdated: timeOf(dto.updatedAt),
    messages: dto.messages.map(message => ({
      id: message.id,
      sender: message.sender,
      senderName: message.senderName,
      text: message.text,
      time: timeOf(message.at),
    })),
  };
}

const countMessages = (list: ChatConversation[]) => list.reduce((sum, c) => sum + c.messages.length, 0);

/**
 * Hội thoại hỗ trợ lưu ở service chat: người dùng chỉ đọc/ghi hội thoại của mình (theo phiên đăng nhập),
 * quản trị viên đọc và trả lời mọi hội thoại. Chat người mua - shop dùng chung một kết nối SSE với hội thoại hỗ trợ.
 */
export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id ?? null;
  const isAdmin = currentUser?.role === 'ADMIN';

  const [state, setState] = useState<{ userId: string | null; mine: ChatConversation | null; all: ChatConversation[] }>(
    { userId: null, mine: null, all: [] });
  const messageCount = useRef(0);
  const { chats: shopChats, ready: shopChatsReady, reload: reloadShopChats } = useShopChats(userId);
  // Kèm id người mở: đổi tài khoản thì khung chat của người trước tự đóng.
  const [popup, setPopup] = useState<{ userId: string | null; target: ShopChatTarget } | null>(null);

  const owner = useRef<string | null>(null);
  const allRef = useRef<ChatConversation[]>([]);

  const apply = useCallback((forUser: string, mine: ChatConversation | null, all?: ChatConversation[]) => {
    if (owner.current !== forUser) {
      owner.current = forUser;
      allRef.current = [];
      messageCount.current = 0;
    }
    if (all) allRef.current = all;
    const total = (mine?.messages.length ?? 0) + countMessages(allRef.current);
    // Chuông khi có tin mới (không kêu ở lần tải đầu).
    if (messageCount.current > 0 && total > messageCount.current) playChime();
    messageCount.current = total;
    setState({ userId: forUser, mine, all: allRef.current });
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const [{ conversation }, admin] = await Promise.all([
      coreApi<{ conversation: SupportConversationDto | null }>('/support/conversation'),
      isAdmin ? coreApi<{ conversations: SupportConversationDto[] }>('/admin/support/conversations') : null,
    ]);
    apply(userId, conversation ? toUiConversation(conversation) : null, admin?.conversations.map(toUiConversation));
  }, [userId, isAdmin, apply]);

  // Tin mới đến qua Server-Sent Events: service chat báo "hội thoại X vừa đổi" thì tải lại. Mỗi lần (nối lại) kết nối
  // cũng tải lại để bù những gì lỡ. Luồng bị từ chối (401, 503) thì thử lại sau, trong lúc đó hỏi lại định kỳ.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let source: EventSource | null = null;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let fallback: ReturnType<typeof setInterval> | null = null;
    const tickSupport = () => load().catch(error => { if (active) console.warn('Không tải được hội thoại hỗ trợ:', error); });
    const tickChats = () => reloadShopChats().catch(error => { if (active) console.warn('Không tải được tin nhắn với shop:', error); });
    const tick = () => {
      void tickSupport();
      void tickChats();
    };
    const schedule = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(tickSupport, 150);
    };
    // Luồng mở xong thì tải hội thoại; chậm hoặc không mở được thì không chờ nữa.
    const initial = setTimeout(tick, 2000);
    const connect = () => {
      if (!active) return;
      source = new EventSource('/api/v1/support/stream');
      source.onopen = () => {
        clearTimeout(initial);
        if (fallback) clearInterval(fallback);
        fallback = null;
        tick();
      };
      source.addEventListener('changed', schedule);
      source.addEventListener('chats', tickChats);
      source.onerror = () => {
        if (source?.readyState !== EventSource.CLOSED) return;
        source.close();
        fallback ??= setInterval(tick, FALLBACK_POLL_MS);
        retry = setTimeout(connect, 15_000);
      };
    };
    connect();
    return () => {
      active = false;
      clearTimeout(initial);
      source?.close();
      if (debounce) clearTimeout(debounce);
      if (retry) clearTimeout(retry);
      if (fallback) clearInterval(fallback);
    };
  }, [userId, load, reloadShopChats]);

  const mine = state.userId === userId ? state.mine : null;
  const conversations = state.userId === userId && isAdmin ? state.all : [];

  /** Chạy một thao tác gửi tin; báo lỗi và trả về false nếu không được. */
  const send = async (action: () => Promise<unknown>) => {
    try {
      await action();
      return true;
    } catch (error) {
      notify.error(error, 'Không gửi được tin nhắn. Vui lòng thử lại.');
      return false;
    }
  };

  const sendMessage = (text: string) => send(async () => {
    const { conversation } = await coreApi<{ conversation: SupportConversationDto }>('/support/messages', { method: 'POST', body: { text } });
    if (userId) apply(userId, toUiConversation(conversation));
  });

  const replyAsAdmin = (conversationId: string, text: string) => send(async () => {
    await coreApi(`/admin/support/conversations/${encodeURIComponent(conversationId)}/messages`, { method: 'POST', body: { text } });
    await load().catch(() => {});
  });

  const markReadByAdmin = useCallback(async (conversationId: string) => {
    try {
      await coreApi(`/admin/support/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'POST' });
      await load();
    } catch (error) {
      console.warn('Không đánh dấu đã đọc được:', error);
    }
  }, [load]);

  return (
    <ChatContext.Provider value={{
      conversations, myMessages: mine?.messages ?? NO_MESSAGES, sendMessage, replyAsAdmin, markReadByAdmin,
      shopChats, shopChatsReady, reloadShopChats,
      shopPopup: userId && popup?.userId === userId ? popup.target : null,
      openShopChat: target => setPopup({ userId, target }),
      closeShopChat: () => setPopup(null),
    }}>
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};
