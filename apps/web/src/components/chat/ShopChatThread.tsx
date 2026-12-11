'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Package, Send, X } from 'lucide-react';
import type { ChatProductDto, ShopChatDto, ShopChatMessageDto, ShopChatMessagesDto, ShopChatSide } from '@nextshop/contracts';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { useChat, type ShopChatTarget } from '@/context/ChatContext';
import { coreApi } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { formatEventTime } from '@/utils/order-ops';
import { mergeLatest, mergeOlder } from '@/utils/shop-chat';

const EMPTY: ShopChatMessagesDto = { messages: [], hasMore: false };

/**
 * Nội dung một cuộc trò chuyện và ô nhắn; khung cha phải là flex dọc có chiều cao.
 * `chat` bỏ trống: hai bên chưa nhắn lần nào, tin đầu tiên mở cuộc trò chuyện. Đổi cuộc trò chuyện thì đổi `key`.
 */
export function ShopChatThread({ side, otherId, chat, product, draft = '' }: {
  side: ShopChatSide;
  otherId: string;
  chat?: ShopChatDto;
  product?: ShopChatTarget['product'];
  draft?: string;
}) {
  const { reloadShopChats } = useChat();
  const [loaded, setLoaded] = useState(EMPTY);
  const [failed, setFailed] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState(draft);
  const [attached, setAttached] = useState(product);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // Đang chèn tin cũ lên đầu: khoảng cách từ chỗ đang xem tới cuối danh sách, để giữ nguyên chỗ đang xem.
  const keepFromBottom = useRef<number | null>(null);

  const chatId = chat?.id;
  const unread = chat?.unread ?? 0;
  const latestId = chat?.lastMessage.id;
  const { messages, hasMore } = loaded;
  const shownId = messages.at(-1)?.id;

  useEffect(() => {
    if (!chatId) return;
    let active = true;
    coreApi<ShopChatMessagesDto>(`/chats/${chatId}/messages`).then(page => {
      if (!active) return;
      setLoaded(current => mergeLatest(current, page));
      setFailed(false);
    }, error => {
      if (!active) return;
      console.warn('Không tải được tin nhắn:', error);
      setFailed(true);
    });
    return () => { active = false; };
  }, [chatId, latestId]);

  // Đang nhìn vào cuộc trò chuyện thì tin vừa hiện là đã đọc.
  useEffect(() => {
    if (!chatId || !unread || !shownId) return;
    const mark = () => {
      if (document.visibilityState !== 'visible') return;
      coreApi(`/chats/${chatId}/read`, { method: 'POST', body: { messageId: shownId } }).then(reloadShopChats).catch(() => {});
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [chatId, unread, shownId, reloadShopChats]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight - (keepFromBottom.current ?? 0);
    keepFromBottom.current = null;
  }, [messages.length, shownId]);

  const loadOlder = async () => {
    if (loadingOlder || !chatId || !messages[0]) return;
    setLoadingOlder(true);
    try {
      const page = await coreApi<ShopChatMessagesDto>(`/chats/${chatId}/messages?before=${messages[0].id}`);
      if (listRef.current) keepFromBottom.current = listRef.current.scrollHeight - listRef.current.scrollTop;
      setLoaded(current => mergeOlder(current, page));
    } catch (error) {
      notify.error(error, 'Không tải được tin cũ hơn.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || !text.trim()) return;
    setSending(true);
    try {
      const path = side === 'BUYER' ? `/chats/shops/${encodeURIComponent(otherId)}/messages` : `/chats/${chatId}/messages`;
      await coreApi(path, { method: 'POST', body: { text: text.trim(), ...(attached ? { productId: attached.id } : {}) } });
      setText('');
      setAttached(undefined);
      await reloadShopChats().catch(() => {});
    } catch (error) {
      // Gửi lỗi thì giữ lại chữ vừa gõ.
      notify.error(error, 'Không gửi được tin nhắn. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  const lastMine = messages.findLast(message => message.sender === side);
  const seenId = lastMine && chat && chat.otherReadId >= lastMine.id ? lastMine.id : null;

  return (
    <>
      <div ref={listRef} role="log" aria-label="Tin nhắn" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
        {hasMore && (
          <button type="button" onClick={() => void loadOlder()} disabled={loadingOlder} className="block mx-auto px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold cursor-pointer disabled:opacity-60">
            Xem tin cũ hơn
          </button>
        )}
        {!messages.length && (
          <p className="text-center text-slate-500 py-4">
            {chatId ? (failed ? 'Không tải được tin nhắn.' : 'Đang tải tin nhắn...') : 'Hỏi shop về sản phẩm, tình trạng còn hàng hoặc đơn của bạn.'}
          </p>
        )}
        {messages.map(message => (
          <Message key={message.id} message={message} mine={message.sender === side} seen={message.id === seenId} />
        ))}
      </div>

      <form onSubmit={send} className="p-3 border-t border-slate-200 space-y-2">
        {attached && (
          <p className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
            <Package className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Hỏi về: <strong>{attached.title}</strong></span>
            <button type="button" onClick={() => setAttached(undefined)} aria-label="Bỏ sản phẩm đính kèm" className="ml-auto p-1 rounded hover:bg-amber-100 cursor-pointer shrink-0"><X className="w-3.5 h-3.5" /></button>
          </p>
        )}
        <div className="flex items-center gap-2">
          <input value={text} onChange={event => setText(event.target.value)} maxLength={2000} placeholder="Nhập tin nhắn..." aria-label="Nội dung tin nhắn"
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 outline-none focus:border-amber-400" />
          <button type="submit" disabled={sending || !text.trim()} aria-label="Gửi" className="w-10 h-10 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0">
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </>
  );
}

function Message({ message, mine, seen }: { message: ShopChatMessageDto; mine: boolean; seen: boolean }) {
  return (
    <div className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`} data-testid="chat-message">
      {message.product && <ProductCard product={message.product} />}
      <p className={`max-w-[85%] px-3 py-2 rounded-2xl whitespace-pre-line break-words ${mine ? 'bg-amber-400 text-slate-950' : 'bg-white border border-slate-200 text-slate-900'}`}>{message.text}</p>
      <span className="text-[10px] text-slate-500 px-1">{formatEventTime(message.at)}{seen && ' · Đã xem'}</span>
    </div>
  );
}

function ProductCard({ product }: { product: ChatProductDto }) {
  const body = (
    <>
      <span className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative"><ProductImage src={product.image ?? undefined} alt="" sizes="40px" /></span>
      <span className="font-bold line-clamp-2 min-w-0">{product.title}</span>
    </>
  );
  const className = 'max-w-[85%] flex items-center gap-2.5 p-2 rounded-xl bg-white border border-slate-200 text-slate-900';
  return product.slug
    ? <Link href={routes.product(product.slug)} className={`${className} hover:border-amber-400`}>{body}</Link>
    : <div className={className}>{body}</div>;
}
