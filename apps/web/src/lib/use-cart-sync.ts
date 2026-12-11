'use client';

import { useEffect } from 'react';
import type { CartDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { getCartSnapshot, subscribeCart, writeCart } from '@/utils/cart-storage';
import { CART_SYNC_KEY, hasUnsentChanges, parseSync, syncCart, type CartApi, type CartStore } from '@/utils/cart-sync';

const DEBOUNCE_MS = 400;

const store: CartStore = {
  readCart: getCartSnapshot,
  writeCart: lines => writeCart(() => lines),
  readSync: () => {
    try {
      return parseSync(window.localStorage.getItem(CART_SYNC_KEY));
    } catch {
      return null;
    }
  },
  writeSync: sync => {
    try {
      if (sync) window.localStorage.setItem(CART_SYNC_KEY, JSON.stringify(sync));
      else window.localStorage.removeItem(CART_SYNC_KEY);
    } catch {
      // Trình duyệt chặn localStorage: giỏ chỉ giữ trong phiên này.
    }
  },
};

const api: CartApi = {
  load: () => coreApi<CartDto>('/me/cart'),
  merge: lines => coreApi<CartDto>('/me/cart/merge', { method: 'POST', body: { lines } }),
  change: changes => coreApi<CartDto>('/me/cart', { method: 'PATCH', body: { changes } }),
};

/**
 * Giữ giỏ trong trình duyệt khớp với giỏ của tài khoản: lúc đăng nhập, sau mỗi lần đổi giỏ và khi quay lại tab.
 * `userId`: null là khách, undefined là chưa biết (đang khôi phục phiên, hoặc không hỏi được server).
 */
export function useCartSync(userId: string | null | undefined) {
  useEffect(() => {
    if (userId === undefined) return;
    let active = true;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          await syncCart(userId, store, api);
        } while (again && active);
      } catch (error) {
        // Giỏ trong trình duyệt vẫn dùng được; lần đổi giỏ hoặc quay lại tab sau sẽ gửi tiếp.
        console.warn('Chưa đồng bộ được giỏ hàng:', error);
      } finally {
        running = false;
      }
    };

    void run();
    const unsubscribe = subscribeCart(() => {
      if (!userId || !hasUnsentChanges(store, userId)) return;
      clearTimeout(timer);
      timer = setTimeout(run, DEBOUNCE_MS);
    });
    const onVisible = () => { if (userId && document.visibilityState === 'visible') void run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);
}
