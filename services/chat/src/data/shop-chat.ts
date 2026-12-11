import {
  SHOP_CHAT_MAX_UNREAD, SHOP_CHAT_PAGE, type ChatProductDto, type ShopChatDto, type ShopChatMessageDto,
  type ShopChatMessagesDto, type ShopChatSide, type UserDto,
} from '@nextshop/contracts';
import { withTransaction, type Db, type Queryable } from '@nextshop/platform/db';
import { AppError, notFound } from '@nextshop/platform/http';
import type { Directory } from '../clients/directory.ts';

/** Kênh Postgres NOTIFY: cuộc trò chuyện người mua - shop vừa đổi (payload: id người dùng cần tải lại). */
export const SHOP_CHAT_CHANNEL = 'shop_chat_changed';

type ChatRow = { id: number; buyer_id: string; seller_id: string };
type MessageRow = { id: number; sender: ShopChatSide; text: string; product: ChatProductDto | null; created_at: Date };
type ListRow = ChatRow & { buyer_read_id: number; seller_read_id: number; unread: number; message: Omit<MessageRow, 'created_at'> & { created_at: string } };
type Input = { text: string; productId?: string };

const LIST_LIMIT = 200;

const toMessage = (row: Omit<MessageRow, 'created_at'> & { created_at: Date | string }): ShopChatMessageDto => ({
  id: row.id, sender: row.sender, text: row.text, product: row.product, at: new Date(row.created_at).toISOString(),
});

const sideOf = (chat: ChatRow, userId: string): ShopChatSide => (chat.buyer_id === userId ? 'BUYER' : 'SELLER');

/** Cả hai bên tải lại: bên nhận thấy tin mới, bên gửi (tab khác, máy khác) thấy tin của mình và "đã xem". */
async function changed(client: Queryable, chat: ChatRow) {
  for (const userId of [chat.buyer_id, chat.seller_id]) await client.query('SELECT pg_notify($1, $2)', [SHOP_CHAT_CHANNEL, userId]);
}

/** Các cuộc trò chuyện của người dùng (cả khi mua lẫn khi bán), mới nhất trước; `chatId`: chỉ cuộc này. */
export async function listChats(db: Queryable, directory: Directory, userId: string, chatId: number | null = null): Promise<ShopChatDto[]> {
  const { rows } = await db.query<ListRow>(`
    SELECT c.*, to_jsonb(m) AS message, (
      SELECT count(*)::int FROM (
        SELECT 1 FROM shop_chat.messages u
        WHERE u.chat_id = c.id AND u.id > CASE WHEN c.buyer_id = $1 THEN c.buyer_read_id ELSE c.seller_read_id END
          AND u.sender = CASE WHEN c.buyer_id = $1 THEN 'SELLER' ELSE 'BUYER' END
        LIMIT ${SHOP_CHAT_MAX_UNREAD}) t) AS unread
    FROM shop_chat.chats c JOIN shop_chat.messages m ON m.id = c.last_message_id
    WHERE (c.buyer_id = $1 OR c.seller_id = $1) AND ($2::bigint IS NULL OR c.id = $2)
    ORDER BY c.updated_at DESC, c.id DESC LIMIT ${LIST_LIMIT}`, [userId, chatId]);
  const [users, shops] = await Promise.all([
    directory.findUsers(rows.filter(row => row.seller_id === userId).map(row => row.buyer_id)),
    directory.findShopNames(rows.filter(row => row.buyer_id === userId).map(row => row.seller_id)),
  ]);
  return rows.map(row => {
    const side = sideOf(row, userId);
    return {
      id: String(row.id),
      side,
      other: side === 'BUYER'
        ? { id: row.seller_id, name: shops.get(row.seller_id) ?? 'Gian hàng' }
        : { id: row.buyer_id, name: users.get(row.buyer_id)?.name ?? 'Người mua' },
      unread: row.unread,
      otherReadId: side === 'BUYER' ? row.seller_read_id : row.buyer_read_id,
      lastMessage: toMessage(row.message),
    };
  });
}

/** Cuộc trò chuyện mà người dùng tham gia; người ngoài nhận 404 như thể không có. */
async function requireChat(db: Queryable, chatId: number, userId: string): Promise<ChatRow> {
  const { rows: [chat] } = await db.query<ChatRow>(
    `SELECT id, buyer_id, seller_id FROM shop_chat.chats WHERE id = $1 AND (buyer_id = $2 OR seller_id = $2)`, [chatId, userId]);
  if (!chat) throw notFound('cuộc trò chuyện');
  return chat;
}

/** Một trang tin nhắn; `before`: các tin cũ hơn tin này. */
export async function listMessages(db: Queryable, chatId: number, userId: string, before?: number): Promise<ShopChatMessagesDto> {
  await requireChat(db, chatId, userId);
  const { rows } = await db.query<MessageRow>(`
    SELECT id, sender, text, product, created_at FROM shop_chat.messages
    WHERE chat_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`,
  [chatId, before ?? null, SHOP_CHAT_PAGE + 1]);
  return { messages: rows.slice(0, SHOP_CHAT_PAGE).reverse().map(toMessage), hasMore: rows.length > SHOP_CHAT_PAGE };
}

/** Sản phẩm đính kèm: phải đang bán và là hàng của shop trong cuộc trò chuyện. */
async function attachedProduct(directory: Directory, sellerId: string, productId?: string): Promise<ChatProductDto | null> {
  if (!productId) return null;
  const product = await directory.findProduct(productId);
  if (!product || product.sellerId !== sellerId) {
    throw new AppError(400, 'CHAT_PRODUCT', 'Sản phẩm này không còn bán ở gian hàng.');
  }
  const { id, title, slug, image } = product;
  return { id, title, slug, image };
}

async function addMessage(client: Queryable, chatId: number, sender: ShopChatSide, text: string, product: ChatProductDto | null) {
  // Khóa dòng cuộc trò chuyện trước khi lấy id tin: id tăng đúng thứ tự commit, "đã đọc tới id X" không bỏ sót tin.
  const { rows: [chat] } = await client.query<ChatRow>(
    `SELECT id, buyer_id, seller_id FROM shop_chat.chats WHERE id = $1 FOR UPDATE`, [chatId]);
  const { rows: [message] } = await client.query<{ id: number }>(`
    INSERT INTO shop_chat.messages (chat_id, sender, text, product) VALUES ($1, $2, $3, $4) RETURNING id`,
  [chatId, sender, text, product && JSON.stringify(product)]);
  const readColumn = sender === 'BUYER' ? 'buyer_read_id' : 'seller_read_id';
  // Trả lời tức là đã đọc các tin trước đó.
  await client.query(`
    UPDATE shop_chat.chats SET last_message_id = $2, ${readColumn} = $2, updated_at = now() WHERE id = $1`, [chatId, message!.id]);
  await changed(client, chat!);
}

/** Người mua nhắn cho shop; tin đầu tiên mở cuộc trò chuyện. */
export async function sendToShop(db: Db, directory: Directory, buyer: UserDto, sellerId: string, { text, productId }: Input) {
  if (buyer.id === sellerId) throw new AppError(400, 'CHAT_SELF', 'Bạn không thể nhắn cho gian hàng của chính mình.');
  const { rows: [existing] } = await db.query<{ id: number }>(
    `SELECT id FROM shop_chat.chats WHERE buyer_id = $1 AND seller_id = $2`, [buyer.id, sellerId]);
  // Đã từng nhắn thì không phụ thuộc core (core tắt vẫn nhắn tiếp được).
  if (!existing && !await directory.shopExists(sellerId)) throw notFound('gian hàng');
  const product = await attachedProduct(directory, sellerId, productId);
  const id = await withTransaction(db, async client => {
    const { rows: [chat] } = await client.query<{ id: number }>(`
      INSERT INTO shop_chat.chats (buyer_id, seller_id) VALUES ($1, $2)
      ON CONFLICT (buyer_id, seller_id) DO UPDATE SET updated_at = now() RETURNING id`, [buyer.id, sellerId]);
    await addMessage(client, chat!.id, 'BUYER', text, product);
    return chat!.id;
  });
  return (await listChats(db, directory, buyer.id, id))[0]!;
}

/** Một trong hai bên nhắn tiếp trong cuộc trò chuyện đã có. */
export async function sendMessage(db: Db, directory: Directory, userId: string, chatId: number, { text, productId }: Input) {
  const chat = await requireChat(db, chatId, userId);
  const product = await attachedProduct(directory, chat.seller_id, productId);
  await withTransaction(db, client => addMessage(client, chatId, sideOf(chat, userId), text, product));
  return (await listChats(db, directory, userId, chatId))[0]!;
}

/** Người dùng đã đọc tới tin `messageId`. */
export async function markRead(db: Db, userId: string, chatId: number, messageId: number) {
  const chat = await requireChat(db, chatId, userId);
  const column = sideOf(chat, userId) === 'BUYER' ? 'buyer_read_id' : 'seller_read_id';
  await withTransaction(db, async client => {
    // Không lùi lại, không vượt quá tin cuối (id gửi bừa không che mất tin sẽ đến).
    const { rowCount } = await client.query(`
      UPDATE shop_chat.chats SET ${column} = LEAST($2::bigint, last_message_id)
      WHERE id = $1 AND ${column} < LEAST($2::bigint, last_message_id)`, [chatId, messageId]);
    if (rowCount) await changed(client, chat);
  });
}

/** Dữ liệu demo: tạo cuộc trò chuyện với các tin có sẵn nếu hai bên chưa nhắn lần nào. */
export async function seedChat(db: Db, buyerId: string, sellerId: string, messages: Array<{ sender: ShopChatSide; text: string; minutesAgo: number }>) {
  await withTransaction(db, async client => {
    const { rows: [chat] } = await client.query<{ id: number }>(`
      INSERT INTO shop_chat.chats (buyer_id, seller_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id`, [buyerId, sellerId]);
    if (!chat) return;
    for (const { sender, text, minutesAgo } of messages) {
      await addMessage(client, chat.id, sender, text, null);
      await client.query(`
        UPDATE shop_chat.messages SET created_at = now() - make_interval(mins => $2)
        WHERE id = (SELECT last_message_id FROM shop_chat.chats WHERE id = $1)`, [chat.id, minutesAgo]);
      await client.query(`UPDATE shop_chat.chats SET updated_at = now() - make_interval(mins => $2) WHERE id = $1`, [chat.id, minutesAgo]);
    }
  });
}
