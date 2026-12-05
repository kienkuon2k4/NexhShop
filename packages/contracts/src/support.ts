import { z } from 'zod';
import type { UserRole } from './identity.ts';

export const supportMessageRequestSchema = z.object({
  text: z.string().trim().min(1, 'Tin nhắn trống.').max(2000, 'Tin nhắn tối đa 2000 ký tự.'),
});

export type SupportMessageDto = {
  id: string;
  /** user: người mua/chủ shop; agent: quản trị viên; bot: thông báo hệ thống. */
  sender: 'user' | 'agent' | 'bot';
  senderName: string;
  text: string;
  at: string;
};

/** Mỗi tài khoản có một hội thoại hỗ trợ với ban quản trị sàn; id hội thoại là id người dùng. */
export type SupportConversationDto = {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  shopName: string | null;
  /** Người dùng đang chờ quản trị viên (đã yêu cầu gặp người thật). */
  isConnectingAgent: boolean;
  unreadCountForAdmin: number;
  updatedAt: string;
  messages: SupportMessageDto[];
};
