'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { SupportConversationDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { useAuth } from './AuthContext';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot' | 'agent';
  senderName: string;
  text: string;
  time: string;
  quickActions?: { label: string; action: string }[];
}

export interface ChatConversation {
  id: string;
  userEmail: string;
  userName: string;
  userRole: 'CUSTOMER' | 'SELLER' | 'ADMIN';
  shopName?: string;
  isConnectingAgent: boolean;
  unreadCountForAdmin: number;
  lastUpdated: string;
  messages: ChatMessage[];
}

interface ChatContextType {
  /** Mọi hội thoại (chỉ quản trị viên). */
  conversations: ChatConversation[];
  /** Hội thoại của người dùng hiện tại (khung hỗ trợ). */
  activeConversation: ChatConversation;
  sendMessageFromUser: (text: string) => void;
  sendMessageFromAdmin: (conversationId: string, text: string) => void;
  requestLiveAgent: () => void;
  switchChatModeToBot: () => void;
  markConversationAsReadByAdmin: (conversationId: string) => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

const POLL_MS = 3000;

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

function toUiConversation(dto: SupportConversationDto): ChatConversation {
  return {
    id: dto.id,
    userEmail: dto.userEmail,
    userName: dto.userName,
    userRole: dto.userRole,
    shopName: dto.shopName ?? undefined,
    isConnectingAgent: dto.isConnectingAgent,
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

// Lời chào của bot luôn đứng đầu khung chat; không lưu trên server.
function welcomeMessage(name: string | null): ChatMessage {
  if (!name) {
    return {
      id: 'welcome-guest',
      sender: 'bot',
      senderName: 'NextCare Bot',
      text: 'Xin chào bạn! 👋\nVui lòng đăng nhập tài khoản để xem lịch sử trò chuyện và nhắn tin trực tiếp với Quản trị viên sàn.',
      time: 'Vừa xong',
    };
  }
  return {
    id: 'welcome',
    sender: 'bot',
    senderName: 'NextCare Bot',
    text: `Xin chào ${name}! 👋\nTôi là Trợ lý CSKH tự động NextCare 24/7. Bạn có thể tra cứu nhanh thông tin hoặc bấm "Gặp Quản Trị Viên" để được hỗ trợ trực tiếp.`,
    time: 'Vừa xong',
    quickActions: [
      { label: '📦 Kiểm tra đơn hàng', action: 'Kiểm tra tình trạng đơn hàng' },
      { label: '🛡️ Chính sách đổi trả', action: 'Chính sách đổi trả 15 ngày' },
      { label: '🏪 Hướng dẫn mở shop', action: 'Hướng dẫn đăng ký mở Shop' },
    ],
  };
}

// Âm thanh thông báo tin nhắn Web Audio API nhẹ nhàng, không phụ thuộc file ngoài
function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Không chặn nếu trình duyệt chặn autoplay
  }
}

const countMessages = (list: ChatConversation[]) => list.reduce((sum, c) => sum + c.messages.length, 0);

/**
 * Hội thoại hỗ trợ lưu trên core: người dùng chỉ đọc/ghi hội thoại của mình (theo phiên đăng nhập),
 * quản trị viên đọc và trả lời mọi hội thoại. Cập nhật bằng cách hỏi lại định kỳ.
 */
export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id ?? null;
  const isAdmin = currentUser?.role === 'ADMIN';

  const [state, setState] = useState<{ userId: string | null; mine: ChatConversation | null; all: ChatConversation[] }>(
    { userId: null, mine: null, all: [] });
  const messageCount = useRef(0);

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
    if (messageCount.current > 0 && total > messageCount.current) playNotificationChime();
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

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const tick = () => load().catch(error => { if (active) console.warn('Không tải được hội thoại hỗ trợ:', error); });
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [userId, load]);

  const mine = state.userId === userId ? state.mine : null;
  const conversations = state.userId === userId && isAdmin ? state.all : [];

  const welcome = welcomeMessage(currentUser ? currentUser.name : null);
  const activeConversation: ChatConversation = {
    id: userId ?? 'guest',
    userEmail: currentUser?.email ?? '',
    userName: currentUser?.name ?? 'Khách Vãng Lai',
    userRole: currentUser?.role ?? 'CUSTOMER',
    shopName: currentUser?.shopInfo?.shopName,
    isConnectingAgent: mine?.isConnectingAgent ?? false,
    unreadCountForAdmin: mine?.unreadCountForAdmin ?? 0,
    lastUpdated: mine?.lastUpdated ?? 'Vừa xong',
    messages: [welcome, ...(mine?.messages ?? [])],
  };

  const run = async (path: string, body?: unknown) => {
    if (!userId) return;
    try {
      const { conversation } = await coreApi<{ conversation: SupportConversationDto | null }>(path, { method: 'POST', body });
      apply(userId, conversation ? toUiConversation(conversation) : null);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Không gửi được tin nhắn. Vui lòng thử lại.');
    }
  };

  const sendMessageFromUser = (text: string) => {
    if (!text.trim()) return;
    void run('/support/messages', { text: text.trim() });
  };

  const requestLiveAgent = () => { void run('/support/agent'); };
  const switchChatModeToBot = () => { void run('/support/bot'); };

  const sendMessageFromAdmin = async (conversationId: string, text: string) => {
    if (!text.trim() || !userId) return;
    try {
      await coreApi(`/admin/support/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: 'POST', body: { text: text.trim() },
      });
      await load();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Không gửi được tin nhắn. Vui lòng thử lại.');
    }
  };

  const markConversationAsReadByAdmin = async (conversationId: string) => {
    const target = conversations.find(c => c.id === conversationId);
    if (!target || target.unreadCountForAdmin === 0) return;
    try {
      await coreApi(`/admin/support/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'POST' });
      await load();
    } catch (error) {
      console.warn('Không đánh dấu đã đọc được:', error);
    }
  };

  return (
    <ChatContext.Provider value={{
      conversations,
      activeConversation,
      sendMessageFromUser,
      sendMessageFromAdmin,
      requestLiveAgent,
      switchChatModeToBot,
      markConversationAsReadByAdmin,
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
