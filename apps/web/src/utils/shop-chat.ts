import type { ShopChatDto, ShopChatMessageDto, ShopChatMessagesDto, ShopChatSide } from '@nextshop/contracts';

// Hàm thuần của chat người mua - shop; tải và gửi tin ở lib/use-shop-chats và components/chat.

/** Tổng tin chưa đọc của một vai (khi mua hoặc khi bán). */
export const unreadOf = (chats: readonly ShopChatDto[], side: ShopChatSide) =>
  chats.reduce((sum, chat) => sum + (chat.side === side ? chat.unread : 0), 0);

export const unreadLabel = (count: number) => (count > 99 ? '99+' : String(count));

/** Gộp hai danh sách tin: bỏ trùng, cũ trước mới sau. */
function merge(current: ShopChatMessageDto[], more: ShopChatMessageDto[]) {
  const byId = new Map([...current, ...more].map(message => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** Gộp trang tin mới nhất vừa tải vào các tin đang hiện. */
export function mergeLatest(current: ShopChatMessagesDto, page: ShopChatMessagesDto): ShopChatMessagesDto {
  const newest = current.messages.at(-1);
  if (!newest) return page;
  // Vắng lâu, số tin mới nhiều hơn một trang: giữ tin cũ sẽ hở ở giữa, nên bắt đầu lại từ trang mới.
  if (page.hasMore && page.messages[0] && page.messages[0].id > newest.id) return page;
  return { messages: merge(current.messages, page.messages), hasMore: current.hasMore };
}

/** Thêm một trang tin cũ hơn vào đầu. */
export const mergeOlder = (current: ShopChatMessagesDto, page: ShopChatMessagesDto): ShopChatMessagesDto =>
  ({ messages: merge(current.messages, page.messages), hasMore: page.hasMore });
