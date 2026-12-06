'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationDto, NotificationListDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';

const timeAgo = (iso: string) => {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'Vừa xong';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} giờ trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
};

export type NotificationFeed = {
  items: NotificationDto[];
  unread: number;
  live: boolean;
  markRead: (ids?: string[]) => Promise<void>;
};

/**
 * Thông báo của người dùng: danh sách lấy qua REST, thông báo mới đến ngay qua Server-Sent Events.
 * Server đóng luồng định kỳ (token nội bộ hết hạn); EventSource tự nối lại và gửi Last-Event-ID để nhận bù.
 * Gọi một lần cho cả trang (một kết nối SSE), truyền kết quả cho các nút chuông.
 */
export function useNotifications(userId: string | null): NotificationFeed {
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(false);

  // Đổi tài khoản / đăng xuất: xóa thông báo của người trước.
  const [syncedUser, setSyncedUser] = useState(userId);
  if (userId !== syncedUser) {
    setSyncedUser(userId);
    setItems([]);
    setUnread(0);
    setLive(false);
  }

  useEffect(() => {
    if (!userId) return;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const connect = (after: string) => {
      if (cancelled) return;
      source = new EventSource(`/api/v1/notifications/stream?after=${after}`);
      source.onopen = () => setLive(true);
      source.addEventListener('notification', event => {
        const notification = JSON.parse((event as MessageEvent).data) as NotificationDto;
        setItems(current => current.some(item => item.id === notification.id)
          ? current
          : [notification, ...current].slice(0, 30));
      });
      source.addEventListener('unread', event => {
        setUnread((JSON.parse((event as MessageEvent).data) as { unread: number }).unread);
      });
      source.onerror = () => {
        setLive(false);
        // CONNECTING: trình duyệt tự nối lại. CLOSED: server từ chối (401, 503...): tải lại sau.
        if (source?.readyState === EventSource.CLOSED) {
          source.close();
          retry = setTimeout(() => void load(), 15_000);
        }
      };
    };

    const load = async () => {
      try {
        const list = await coreApi<NotificationListDto>('/notifications?limit=20');
        if (cancelled) return;
        setItems(list.notifications);
        setUnread(list.unread);
        connect(list.notifications[0]?.id ?? '0');
      } catch {
        if (!cancelled) retry = setTimeout(() => void load(), 15_000);
      }
    };
    void load();

    return () => {
      cancelled = true;
      source?.close();
      if (retry) clearTimeout(retry);
    };
  }, [userId]);

  const markRead = useCallback(async (ids?: string[]) => {
    setItems(current => current.map(item => (!ids || ids.includes(item.id) ? { ...item, read: true } : item)));
    try {
      const result = await coreApi<{ unread: number }>('/notifications/read', {
        method: 'POST', body: ids ? { ids: ids.map(Number) } : {},
      });
      setUnread(result.unread);
    } catch {
      // Không đánh dấu được: lần tải sau sẽ hiện lại đúng trạng thái.
    }
  }, []);

  return { items, unread, live, markRead };
}

/** Nút chuông và danh sách thông báo. */
export function NotificationBell({ feed, variant = 'desktop' }: { feed: NotificationFeed; variant?: 'desktop' | 'mobile' }) {
  const router = useRouter();
  const { items, unread, live, markRead } = feed;
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = (item: NotificationDto) => {
    if (!item.read) void markRead([item.id]);
    setOpen(false);
    if (item.link) router.push(item.link);
  };

  const buttonClass = variant === 'mobile'
    ? 'w-8 h-8 rounded-xl bg-slate-700/80 flex items-center justify-center text-amber-400 cursor-pointer active:scale-95'
    : 'flex items-center justify-center w-9 h-9 md:h-10 md:w-10 rounded-xl header-chip text-slate-200 hover:text-white transition cursor-pointer';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        className={`${buttonClass} relative`}
        title={live ? 'Thông báo' : 'Thông báo (đang kết nối lại...)'}
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-[#273142]">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 z-50 text-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
            <span className="font-extrabold text-slate-800">Thông báo</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markRead()}
                className="flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-600 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Đánh dấu đã đọc hết
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="p-6 text-center text-slate-400">Chưa có thông báo nào.</p>
            ) : items.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => openItem(item)}
                className={`w-full text-left px-4 py-3 hover:bg-amber-50/60 transition cursor-pointer flex gap-2.5 ${item.read ? '' : 'bg-amber-50/40'}`}
              >
                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${item.read ? 'bg-transparent' : 'bg-amber-500'}`} />
                <span className="min-w-0">
                  <span className="block font-bold text-slate-900">{item.title}</span>
                  <span className="block text-slate-600 mt-0.5">{item.body}</span>
                  <span className="block text-[10px] text-slate-400 mt-1">{timeAgo(item.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
