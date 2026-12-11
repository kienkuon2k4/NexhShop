'use client';

import { useCallback, useRef, useState } from 'react';
import type { ShopChatDto } from '@nextshop/contracts';
import { unreadOf } from '@/utils/shop-chat';
import { playChime } from './chime';
import { coreApi } from './core-api';

const NONE: ShopChatDto[] = [];

/** Các cuộc trò chuyện người mua - shop của `userId`. Bên dùng gọi `reload` khi có tín hiệu tin mới. */
export function useShopChats(userId: string | null) {
  const [state, setState] = useState<{ userId: string | null; chats: ShopChatDto[] }>({ userId: null, chats: NONE });
  // Nhiều lần tải chồng nhau: kết quả của lần gọi trước không đè lần gọi sau.
  const calls = useRef({ started: 0, applied: 0 });
  const unread = useRef<{ userId: string; count: number } | null>(null);

  const reload = useCallback(async () => {
    if (!userId) return;
    const call = ++calls.current.started;
    const { chats } = await coreApi<{ chats: ShopChatDto[] }>('/chats');
    if (call < calls.current.applied) return;
    calls.current.applied = call;
    const count = unreadOf(chats, 'BUYER') + unreadOf(chats, 'SELLER');
    // Chuông khi có tin chưa đọc mới (không kêu ở lần tải đầu).
    if (unread.current?.userId === userId && count > unread.current.count) playChime();
    unread.current = { userId, count };
    setState({ userId, chats });
  }, [userId]);

  const ready = !!userId && state.userId === userId;
  return { chats: ready ? state.chats : NONE, ready, reload };
}
