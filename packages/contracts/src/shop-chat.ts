import { z } from 'zod';

export const shopChatMessageSchema = z.object({
  text: z.string().trim().min(1, 'Tin nhắn trống.').max(2000, 'Tin nhắn tối đa 2000 ký tự.'),
  /** Sản phẩm đang hỏi (phải là hàng của shop trong cuộc trò chuyện). */
  productId: z.string().min(1).max(100).optional(),
});

export const shopChatReadSchema = z.object({ messageId: z.number().int().positive() });

/** Số tin mỗi lần tải một cuộc trò chuyện. */
export const SHOP_CHAT_PAGE = 50;
/** Số chưa đọc đếm tới chừng này (giao diện hiện "99+"). */
export const SHOP_CHAT_MAX_UNREAD = 100;

export type ShopChatSide = 'BUYER' | 'SELLER';

/** Sản phẩm đính kèm tin nhắn, chụp lúc gửi. */
export type ChatProductDto = { id: string; title: string; slug: string | null; image: string | null };

export type ShopChatMessageDto = {
  id: number;
  sender: ShopChatSide;
  text: string;
  product: ChatProductDto | null;
  at: string;
};

/** Một cuộc trò chuyện người mua - shop, nhìn từ phía người đang đăng nhập. */
export type ShopChatDto = {
  id: string;
  /** Người đang đăng nhập là bên nào của cuộc trò chuyện. */
  side: ShopChatSide;
  /** Bên kia: shop (id người bán, tên shop) hoặc người mua. */
  other: { id: string; name: string };
  unread: number;
  /** Bên kia đã đọc tới tin có id này. */
  otherReadId: number;
  lastMessage: ShopChatMessageDto;
};

/** Một trang tin nhắn, cũ trước mới sau. */
export type ShopChatMessagesDto = { messages: ShopChatMessageDto[]; hasMore: boolean };
