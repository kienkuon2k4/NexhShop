import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';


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

// Lưu trữ file trên đĩa để bền vững dữ liệu qua các lần restart server
const DATA_FILE = path.join(process.env.NEXTSHOP_DATA_DIR ?? process.cwd(), '.chat_data.json');

let serverConversations: ChatConversation[] | null = null;
let currentVersion = 1;

function getCurrentTimeStr(): string {
  const now = new Date();
  const h = now.getHours().toString().padStart(2, '0');
  const m = now.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

function getStoredConversations(): ChatConversation[] {
  if (serverConversations !== null) {
    return serverConversations;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        serverConversations = parsed;
        return serverConversations;
      }
    }
  } catch (err) {
    console.error('Lỗi khi đọc file hội thoại:', err);
  }

  serverConversations = JSON.parse(JSON.stringify(INITIAL_CONVERSATIONS));
  saveToDisk(serverConversations!);
  return serverConversations!;
}

function saveToDisk(convs: ChatConversation[]) {
  serverConversations = convs;
  currentVersion++;
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(convs, null, 2), 'utf-8');
  } catch (err) {
    console.error('Lỗi khi ghi file hội thoại:', err);
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const clientVersion = parseInt(searchParams.get('v') || '0', 10);

  const convs = getStoredConversations();

  if (clientVersion && clientVersion === currentVersion) {
    return NextResponse.json({
      success: true,
      modified: false,
      version: currentVersion
    });
  }

  return NextResponse.json({
    success: true,
    modified: true,
    version: currentVersion,
    conversations: convs
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action;
    const convs = [...getStoredConversations()];
    const timeStr = getCurrentTimeStr();

    if (action === 'SEND_USER_MESSAGE') {
      const { text, userEmail, userName, userRole, shopName, userId, conversationId } = body;
      if (!text || typeof text !== 'string') {
        return NextResponse.json({ success: false, error: 'Tin nhắn trống' }, { status: 400 });
      }

      if (!userEmail || typeof userEmail !== 'string' || !userEmail.trim()) {
        return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập để gửi tin nhắn' }, { status: 401 });
      }

      const normalizedEmail = userEmail.trim().toLowerCase();
      const isSeller = userRole === 'SELLER';
      const senderDisplayName = userName || (isSeller ? 'Shop Bán Hàng' : 'Khách Hàng');

      // Xác định ID hội thoại riêng cho từng tài khoản
      let targetId = conversationId;
      if (!targetId) {
        if (normalizedEmail === 'customer@nextshop.vn') {
          targetId = 'conv-customer-01';
        } else if (normalizedEmail === 'seller@nextshop.vn') {
          targetId = 'conv-seller-01';
        } else {
          targetId = `conv-${userId || normalizedEmail.replace(/[^a-zA-Z0-9]/g, '_')}`;
        }
      }

      const newMsg: ChatMessage = {
        id: `usr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        sender: 'user',
        senderName: senderDisplayName,
        text: text.trim(),
        time: timeStr
      };

      // Tìm hội thoại theo targetId hoặc email người dùng
      const existingIndex = convs.findIndex(c => 
        c.id === targetId || 
        c.userEmail.toLowerCase() === normalizedEmail
      );

      if (existingIndex >= 0) {
        const targetConv = convs[existingIndex];
        const updatedConv: ChatConversation = {
          ...targetConv,
          userName: senderDisplayName,
          userRole: isSeller ? 'SELLER' : (userRole || 'CUSTOMER'),
          shopName: shopName || targetConv.shopName,
          isConnectingAgent: true,
          unreadCountForAdmin: (targetConv.unreadCountForAdmin || 0) + 1,
          lastUpdated: timeStr,
          messages: [...targetConv.messages, newMsg]
        };

        // Di chuyển cuộc hội thoại có tin mới lên đầu danh sách
        convs.splice(existingIndex, 1);
        convs.unshift(updatedConv);
      } else {
        const newConv: ChatConversation = {
          id: targetId,
          userEmail: normalizedEmail,
          userName: senderDisplayName,
          userRole: isSeller ? 'SELLER' : (userRole || 'CUSTOMER'),
          shopName: shopName,
          isConnectingAgent: true,
          unreadCountForAdmin: 1,
          lastUpdated: timeStr,
          messages: [
            {
              id: `bot-init-${Date.now()}`,
              sender: 'bot',
              senderName: 'NextCare Bot',
              text: `Xin chào ${senderDisplayName}! 👋\nTôi là Trợ lý CSKH tự động NextCare 24/7. Bạn có thể tra cứu nhanh thông tin hoặc nhắn tin để Quản trị viên hỗ trợ trực tiếp.`,
              time: timeStr
            },
            newMsg
          ]
        };
        convs.unshift(newConv);
      }

      saveToDisk(convs);
      return NextResponse.json({
        success: true,
        version: currentVersion,
        conversations: convs
      });
    }

    if (action === 'SEND_ADMIN_MESSAGE') {
      const { conversationId, text, adminName } = body;
      if (!text || typeof text !== 'string') {
        return NextResponse.json({ success: false, error: 'Tin nhắn trống' }, { status: 400 });
      }

      const newMsg: ChatMessage = {
        id: `agent-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        sender: 'agent',
        senderName: adminName || '🛡️ Quản Trị Viên Sàn',
        text: text.trim(),
        time: timeStr
      };

      const existingIndex = convs.findIndex(c => c.id === conversationId);
      if (existingIndex >= 0) {
        const targetConv = convs[existingIndex];
        const updatedConv: ChatConversation = {
          ...targetConv,
          unreadCountForAdmin: 0,
          lastUpdated: timeStr,
          messages: [...targetConv.messages, newMsg]
        };
        convs[existingIndex] = updatedConv;
        saveToDisk(convs);
      }

      return NextResponse.json({
        success: true,
        version: currentVersion,
        conversations: convs
      });
    }

    if (action === 'REQUEST_LIVE_AGENT') {
      const { conversationId, userEmail } = body;
      const normalizedEmail = userEmail?.trim().toLowerCase();
      const targetIndex = convs.findIndex(c => 
        (conversationId && c.id === conversationId) || 
        (normalizedEmail && c.userEmail.toLowerCase() === normalizedEmail)
      );
      if (targetIndex >= 0) {
        const targetConv = convs[targetIndex];
        const noticeMsg: ChatMessage = {
          id: `sys-${Date.now()}`,
          sender: 'bot',
          senderName: 'Hệ Thống',
          text: '🔔 Đã kết nối với Tổng Đài Quản Trị Viên trực ca! Quản trị viên đã nhận được tín hiệu ưu tiên.',
          time: timeStr
        };
        convs[targetIndex] = {
          ...targetConv,
          isConnectingAgent: true,
          unreadCountForAdmin: (targetConv.unreadCountForAdmin || 0) + 1,
          messages: [...targetConv.messages, noticeMsg]
        };
        saveToDisk(convs);
      }
      return NextResponse.json({ success: true, version: currentVersion, conversations: convs });
    }

    if (action === 'SWITCH_TO_BOT') {
      const { conversationId, userEmail } = body;
      const normalizedEmail = userEmail?.trim().toLowerCase();
      const targetIndex = convs.findIndex(c => 
        (conversationId && c.id === conversationId) || 
        (normalizedEmail && c.userEmail.toLowerCase() === normalizedEmail)
      );
      if (targetIndex >= 0) {
        convs[targetIndex] = {
          ...convs[targetIndex],
          isConnectingAgent: false
        };
        saveToDisk(convs);
      }
      return NextResponse.json({ success: true, version: currentVersion, conversations: convs });
    }

    if (action === 'MARK_READ') {
      const { conversationId } = body;
      const targetIndex = convs.findIndex(c => c.id === conversationId);
      if (targetIndex >= 0 && convs[targetIndex].unreadCountForAdmin > 0) {
        convs[targetIndex] = {
          ...convs[targetIndex],
          unreadCountForAdmin: 0
        };
        saveToDisk(convs);
      }
      return NextResponse.json({ success: true, version: currentVersion, conversations: convs });
    }

    if (action === 'SYNC') {
      if (Array.isArray(body.conversations) && body.conversations.length > 0) {
        saveToDisk(body.conversations);
      }
      return NextResponse.json({ success: true, version: currentVersion, conversations: getStoredConversations() });
    }

    if (action === 'RESET_DEFAULT') {
      saveToDisk(JSON.parse(JSON.stringify(INITIAL_CONVERSATIONS)));
      return NextResponse.json({ success: true, version: currentVersion, conversations: getStoredConversations() });
    }

    return NextResponse.json({ success: false, error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    console.error('Lỗi POST /api/chat:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
