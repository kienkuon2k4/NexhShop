'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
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
  conversations: ChatConversation[];
  activeConversation: ChatConversation;
  sendMessageFromUser: (text: string) => void;
  sendMessageFromAdmin: (conversationId: string, text: string) => void;
  requestLiveAgent: () => void;
  switchChatModeToBot: () => void;
  markConversationAsReadByAdmin: (conversationId: string) => void;
  resetAllConversationsToDefault: () => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

const CHAT_STORAGE_KEY = 'nextshop_live_chat_conversations';
const CHAT_CHANNEL_NAME = 'nextshop_chat_channel';

const INITIAL_CONVERSATIONS: ChatConversation[] = [
  {
    id: 'conv-customer-01',
    userEmail: 'customer@nextshop.vn',
    userName: 'Nguyễn Văn Mua (Khách Hàng)',
    userRole: 'CUSTOMER',
    isConnectingAgent: true,
    unreadCountForAdmin: 1,
    lastUpdated: '16:30',
    messages: [
      {
        id: 'msg-1',
        sender: 'bot',
        senderName: 'NextCare Bot',
        text: 'Xin chào anh Mua! Tôi là Trợ lý CSKH tự động NextCare. Tôi có thể hỗ trợ gì cho anh hôm nay?',
        time: '16:25'
      },
      {
        id: 'msg-2',
        sender: 'user',
        senderName: 'Nguyễn Văn Mua',
        text: 'Cho mình hỏi đơn hàng Nồi chiên không dầu Philips của mình khi nào giao tới Cầu Giấy ạ?',
        time: '16:28'
      },
      {
        id: 'msg-3',
        sender: 'user',
        senderName: 'Nguyễn Văn Mua',
        text: 'Mình cần gặp tổng đài viên tư vấn trực tiếp để đổi địa chỉ giao hàng gấp!',
        time: '16:30'
      }
    ]
  },
  {
    id: 'conv-seller-01',
    userEmail: 'seller@nextshop.vn',
    userName: 'Shop Gia Dụng Việt (Chủ Gian Hàng)',
    userRole: 'SELLER',
    shopName: 'Gia Dụng Thông Minh Việt',
    isConnectingAgent: true,
    unreadCountForAdmin: 1,
    lastUpdated: '15:45',
    messages: [
      {
        id: 'msg-s1',
        sender: 'user',
        senderName: 'Shop Gia Dụng Việt',
        text: 'Chào Ban Quản Trị Sàn, shop mình muốn đăng ký tham gia chương trình Flash Sale 11/11 sắp tới thì cần những điều kiện gì ạ?',
        time: '15:45'
      },
      {
        id: 'msg-s2',
        sender: 'agent',
        senderName: 'Quản Trị Viên Sàn',
        text: 'Chào Shop Gia Dụng Việt! Sàn NextShop đã nhận được yêu cầu. Điều kiện Flash Sale: Shop có đánh giá từ 4.8★ trở lên và giảm giá tối thiểu 15%. Shop đủ điều kiện nhé!',
        time: '15:48'
      },
      {
        id: 'msg-s3',
        sender: 'user',
        senderName: 'Shop Gia Dụng Việt',
        text: 'Dạ cảm ơn Ban Quản Trị! Mình vừa thêm 3 sản phẩm nồi chiên và máy lọc không khí vào kho, nhờ Admin duyệt giùm nhé.',
        time: '15:50'
      }
    ]
  }
];

function getCurrentTimeStr(): string {
  const now = new Date();
  const h = now.getHours().toString().padStart(2, '0');
  const m = now.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

// Âm thanh thông báo tin nhắn Web Audio API nhẹ nhàng, không phụ thuộc file ngoài
function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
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

export const ChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  
  // Khởi tạo danh sách hội thoại từ localStorage nếu có
  const [conversations, setConversations] = useState<ChatConversation[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(CHAT_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Ignored
      }
    }
    return INITIAL_CONVERSATIONS;
  });

  const serverVersionRef = useRef<number>(0);
  const prevTotalMessagesCountRef = useRef<number>(0);

  // Tính tổng số tin nhắn để phát hiện tin nhắn mới và phát âm thanh
  const countAllMessages = (convs: ChatConversation[]): number => {
    return convs.reduce((acc, c) => acc + (c.messages?.length || 0), 0);
  };

  // Đồng bộ qua BroadcastChannel và Storage Event giữa các tab trong cùng trình duyệt (0ms latency)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(CHAT_CHANNEL_NAME);
        bc.onmessage = (event) => {
          if (event.data?.type === 'CHAT_SYNC' && Array.isArray(event.data.conversations)) {
            setConversations(event.data.conversations);
            if (event.data.playSound) {
              playNotificationChime();
            }
          }
        };
      }
    } catch {
      // Ignored
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === CHAT_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setConversations(parsed);
          }
        } catch {
          // Ignored
        }
      }
    };

    window.addEventListener('storage', handleStorage);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Poll định kỳ qua API Server (/api/chat) để đồng bộ giữa nhiều trình duyệt/thiết bị khác nhau (Chrome, Edge, Điện thoại qua LAN IP)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let isMounted = true;

    const fetchLatestFromServer = async () => {
      try {
        const url = serverVersionRef.current > 0 
          ? `/api/chat?v=${serverVersionRef.current}` 
          : '/api/chat';
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return;

        const data = await res.json();
        if (!isMounted) return;

        if (data.success && data.modified && Array.isArray(data.conversations)) {
          serverVersionRef.current = data.version || (serverVersionRef.current + 1);

          const newTotal = countAllMessages(data.conversations);
          if (prevTotalMessagesCountRef.current > 0 && newTotal > prevTotalMessagesCountRef.current) {
            playNotificationChime();
          }
          prevTotalMessagesCountRef.current = newTotal;

          setConversations(data.conversations);
          try {
            localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(data.conversations));
          } catch {
            // Ignored
          }
        }
      } catch (err) {
        // Tự động bỏ qua lỗi mạng tạm thời trong lúc reload
      }
    };

    // Gọi ngay khi mount
    fetchLatestFromServer();

    // Polling định kỳ mỗi 1.2 giây
    const interval = setInterval(fetchLatestFromServer, 1200);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Hàm phát tán dữ liệu cục bộ tức thì
  const broadcastLocal = (newList: ChatConversation[], playSound = false) => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(newList));
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(CHAT_CHANNEL_NAME);
        bc.postMessage({ type: 'CHAT_SYNC', conversations: newList, playSound });
        bc.close();
      }
    } catch {
      // Ignored
    }
  };

  // Xác định kênh chat cho SupportPopup của người dùng:
  // - Nếu chưa đăng nhập: Không liên kết tới bất kỳ tài khoản nào (activeConversation rỗng/mặc định cho khách).
  // - Nếu đã đăng nhập: Phân loại theo ID/email riêng của từng tài khoản, đảm bảo mỗi user có 1 đoạn chat riêng biệt!
  const isSellerUser = currentUser?.role === 'SELLER';
  let targetConvId = '';
  let targetEmail = '';
  let targetName = '';

  if (currentUser) {
    const normalizedEmail = currentUser.email.trim().toLowerCase();
    targetEmail = normalizedEmail;
    targetName = currentUser.name || (isSellerUser ? 'Shop Bán Hàng' : 'Khách Hàng');
    if (normalizedEmail === 'customer@nextshop.vn') {
      targetConvId = 'conv-customer-01';
    } else if (normalizedEmail === 'seller@nextshop.vn') {
      targetConvId = 'conv-seller-01';
    } else {
      targetConvId = `conv-${currentUser.id || normalizedEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
    }
  } else {
    targetConvId = 'guest';
    targetEmail = '';
    targetName = 'Khách Vãng Lai';
  }

  // Tìm cuộc hội thoại tương ứng trong danh sách
  let activeConversation: ChatConversation;

  if (!currentUser) {
    activeConversation = {
      id: 'guest',
      userEmail: '',
      userName: 'Khách Vãng Lai',
      userRole: 'CUSTOMER',
      isConnectingAgent: false,
      unreadCountForAdmin: 0,
      lastUpdated: 'Vừa xong',
      messages: [
        {
          id: 'guest-init',
          sender: 'bot',
          senderName: 'NextCare Bot',
          text: 'Xin chào bạn! 👋\nVui lòng đăng nhập tài khoản để xem lịch sử trò chuyện và nhắn tin trực tiếp với Quản trị viên sàn.',
          time: 'Vừa xong'
        }
      ]
    };
  } else {
    const matchedConv = conversations.find(c => 
      c.id === targetConvId || 
      (c.userEmail && c.userEmail.toLowerCase() === targetEmail)
    );

    activeConversation = matchedConv || {
      id: targetConvId,
      userEmail: targetEmail,
      userName: targetName,
      userRole: isSellerUser ? 'SELLER' : (currentUser.role || 'CUSTOMER'),
      shopName: currentUser?.shopInfo?.shopName,
      isConnectingAgent: false,
      unreadCountForAdmin: 0,
      lastUpdated: 'Vừa xong',
      messages: [
        {
          id: 'init-1',
          sender: 'bot',
          senderName: 'NextCare Bot',
          text: `Xin chào ${targetName}! 👋\nTôi là Trợ lý CSKH tự động NextCare 24/7. Bạn có thể tra cứu nhanh thông tin hoặc bấm "Gặp Quản Trị Viên" để được hỗ trợ trực tiếp.`,
          time: 'Vừa xong',
          quickActions: [
            { label: '📦 Kiểm tra đơn hàng', action: 'Kiểm tra tình trạng đơn hàng' },
            { label: '🛡️ Chính sách đổi trả', action: 'Chính sách đổi trả 15 ngày' },
            { label: '🏪 Hướng dẫn mở shop', action: 'Hướng dẫn đăng ký mở Shop' }
          ]
        }
      ]
    };
  }

  // Người dùng (Khách mua hàng / Chủ shop) gửi tin nhắn
  const sendMessageFromUser = async (text: string) => {
    if (!text.trim()) return;
    if (!currentUser) {
      console.warn('Vui lòng đăng nhập để gửi tin nhắn');
      return;
    }

    const timeStr = getCurrentTimeStr();
    const newMsg: ChatMessage = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      sender: 'user',
      senderName: targetName,
      text: text.trim(),
      time: timeStr
    };

    // 1. Optimistic Update ngay lập tức (0ms) trên Client
    setConversations(prev => {
      const idx = prev.findIndex(c => 
        c.id === targetConvId || 
        (c.userEmail && c.userEmail.toLowerCase() === targetEmail)
      );
      let nextList: ChatConversation[];

      if (idx >= 0) {
        const target = prev[idx];
        const updated: ChatConversation = {
          ...target,
          userName: targetName,
          userRole: isSellerUser ? 'SELLER' : (currentUser.role || 'CUSTOMER'),
          shopName: currentUser.shopInfo?.shopName || target.shopName,
          isConnectingAgent: true,
          unreadCountForAdmin: (target.unreadCountForAdmin || 0) + 1,
          lastUpdated: timeStr,
          messages: [...target.messages, newMsg]
        };
        nextList = [updated, ...prev.filter((_, i) => i !== idx)];
      } else {
        const newConv: ChatConversation = {
          ...activeConversation,
          id: targetConvId,
          userEmail: targetEmail,
          userName: targetName,
          userRole: isSellerUser ? 'SELLER' : (currentUser.role || 'CUSTOMER'),
          shopName: currentUser.shopInfo?.shopName,
          isConnectingAgent: true,
          unreadCountForAdmin: 1,
          lastUpdated: timeStr,
          messages: [...activeConversation.messages, newMsg]
        };
        nextList = [newConv, ...prev];
      }

      broadcastLocal(nextList, true);
      prevTotalMessagesCountRef.current = countAllMessages(nextList);
      return nextList;
    });

    // 2. Gửi request lên Server API để lưu trữ bền vững và sync liên thiết bị/trình duyệt
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_USER_MESSAGE',
          conversationId: targetConvId,
          userEmail: targetEmail,
          userName: targetName,
          userRole: isSellerUser ? 'SELLER' : (currentUser.role || 'CUSTOMER'),
          shopName: currentUser?.shopInfo?.shopName,
          userId: currentUser.id,
          text: text.trim()
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.conversations)) {
          serverVersionRef.current = data.version || serverVersionRef.current;
          setConversations(data.conversations);
          broadcastLocal(data.conversations, false);
        }
      }
    } catch (err) {
      console.error('Lỗi khi gửi tin nhắn lên server:', err);
    }
  };

  // Quản Trị Viên gửi phản hồi từ Admin Console
  const sendMessageFromAdmin = async (conversationId: string, text: string) => {
    if (!text.trim()) return;

    const timeStr = getCurrentTimeStr();
    const adminMsg: ChatMessage = {
      id: `agent-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      sender: 'agent',
      senderName: '🛡️ Quản Trị Viên Sàn (Admin Support)',
      text: text.trim(),
      time: timeStr
    };

    // 1. Optimistic Update ngay lập tức (0ms) trên Client
    setConversations(prev => {
      const nextList = prev.map(c => {
        if (c.id === conversationId) {
          return {
            ...c,
            unreadCountForAdmin: 0,
            lastUpdated: timeStr,
            messages: [...c.messages, adminMsg]
          };
        }
        return c;
      });

      broadcastLocal(nextList, true);
      prevTotalMessagesCountRef.current = countAllMessages(nextList);
      return nextList;
    });

    // 2. Gửi request lên Server API
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_ADMIN_MESSAGE',
          conversationId,
          text: text.trim(),
          adminName: '🛡️ Quản Trị Viên Sàn'
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.conversations)) {
          serverVersionRef.current = data.version || serverVersionRef.current;
          setConversations(data.conversations);
          broadcastLocal(data.conversations, false);
        }
      }
    } catch (err) {
      console.error('Lỗi khi Admin gửi tin nhắn lên server:', err);
    }
  };

  // Yêu cầu kết nối với Quản Trị Viên trực ca
  const requestLiveAgent = async () => {
    if (!currentUser) return;
    const timeStr = getCurrentTimeStr();
    const noticeMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      sender: 'bot',
      senderName: 'Hệ Thống',
      text: '🔔 Đã kết nối với Tổng Đài Quản Trị Viên trực ca! Mọi tin nhắn của bạn sẽ được chuyển thẳng tới màn hình Quản Trị Viên Sàn.',
      time: timeStr
    };

    setConversations(prev => {
      const nextList = prev.map(c => {
        if (c.id === targetConvId || (c.userEmail && c.userEmail.toLowerCase() === targetEmail)) {
          return {
            ...c,
            isConnectingAgent: true,
            messages: [...c.messages, noticeMsg]
          };
        }
        return c;
      });
      broadcastLocal(nextList, false);
      return nextList;
    });

    try {
      await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REQUEST_LIVE_AGENT',
          conversationId: targetConvId,
          userEmail: targetEmail
        })
      });
    } catch {
      // Ignored
    }
  };

  // Chuyển sang chế độ bot
  const switchChatModeToBot = async () => {
    if (!currentUser) return;
    setConversations(prev => {
      const nextList = prev.map(c => {
        if (c.id === targetConvId || (c.userEmail && c.userEmail.toLowerCase() === targetEmail)) {
          return {
            ...c,
            isConnectingAgent: false
          };
        }
        return c;
      });
      broadcastLocal(nextList, false);
      return nextList;
    });

    try {
      await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SWITCH_TO_BOT',
          conversationId: targetConvId,
          userEmail: targetEmail
        })
      });
    } catch {
      // Ignored
    }
  };

  // Quản trị viên đánh dấu cuộc hội thoại đã đọc
  const markConversationAsReadByAdmin = async (conversationId: string) => {
    setConversations(prev => {
      const target = prev.find(c => c.id === conversationId);
      if (!target || target.unreadCountForAdmin === 0) return prev;

      const nextList = prev.map(c => {
        if (c.id === conversationId) {
          return { ...c, unreadCountForAdmin: 0 };
        }
        return c;
      });
      broadcastLocal(nextList, false);
      return nextList;
    });

    try {
      await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'MARK_READ',
          conversationId
        })
      });
    } catch {
      // Ignored
    }
  };

  // Khôi phục hội thoại mặc định khi cần test lại từ đầu
  const resetAllConversationsToDefault = async () => {
    setConversations(INITIAL_CONVERSATIONS);
    broadcastLocal(INITIAL_CONVERSATIONS, false);
    try {
      await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'RESET_DEFAULT' })
      });
    } catch {
      // Ignored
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
      resetAllConversationsToDefault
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
