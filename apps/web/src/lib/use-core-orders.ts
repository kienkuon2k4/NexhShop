'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OrderDto } from '@nextshop/contracts';
import type { BuyerOrder } from '@/types';
import { coreApi, toUiOrder } from '@/lib/core-api';

const POLL_MS = 5000;

/**
 * Danh sách đơn từ core (đơn của shop hoặc toàn sàn), tự làm mới định kỳ để thấy đơn mới.
 * `path` null khi người dùng không có quyền xem: trả về danh sách rỗng, không gọi API.
 */
export function useCoreOrders(path: '/seller/orders' | '/admin/orders' | null) {
  const [state, setState] = useState<{ path: string | null; orders: BuyerOrder[] }>({ path: null, orders: [] });

  const load = useCallback(async () => {
    if (!path) return;
    const { orders } = await coreApi<{ orders: OrderDto[] }>(path);
    setState({ path, orders: orders.map(toUiOrder) });
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    const tick = () => load().catch(error => { if (active) console.warn('Không tải được đơn hàng:', error); });
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, load]);

  /** Thay một đơn bằng bản server vừa trả về sau thao tác. */
  const replaceOrder = useCallback((order: BuyerOrder) => {
    setState(prev => ({ ...prev, orders: prev.orders.map(o => (o.id === order.id ? order : o)) }));
  }, []);

  return { orders: state.path === path && path ? state.orders : [], refresh: load, replaceOrder };
}
