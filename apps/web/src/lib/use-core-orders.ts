'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OrderDto } from '@nextshop/contracts';
import type { BuyerOrder } from '@/types';
import { coreApi, toUiOrder } from '@/lib/core-api';

const NO_ORDERS: BuyerOrder[] = [];

/**
 * Danh sách đơn từ core (đơn của shop hoặc toàn sàn), tự làm mới định kỳ để thấy đơn mới.
 * `path` null khi người dùng không có quyền xem: trả về danh sách rỗng, không gọi API.
 */
export function useCoreOrders(path: '/seller/orders' | '/admin/orders' | null, pollMs = 5_000) {
  const [state, setState] = useState<{ path: string | null; orders: BuyerOrder[]; loadedAt: number }>(
    { path: null, orders: [], loadedAt: 0 });

  const load = useCallback(async () => {
    if (!path) return;
    const { orders } = await coreApi<{ orders: OrderDto[] }>(path);
    setState({ path, orders: orders.map(toUiOrder), loadedAt: Date.now() });
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    const tick = () => load().catch(error => { if (active) console.warn('Không tải được đơn hàng:', error); });
    tick();
    const timer = setInterval(tick, pollMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, load, pollMs]);

  /** Thay một đơn bằng bản server vừa trả về sau thao tác. */
  const replaceOrder = useCallback((order: BuyerOrder) => {
    setState(prev => ({ ...prev, orders: prev.orders.map(o => (o.id === order.id ? order : o)) }));
  }, []);

  const ready = !!path && state.path === path;
  return {
    orders: ready ? state.orders : NO_ORDERS,
    /** Đã tải được ít nhất một lần. */
    ready,
    /** Thời điểm của dữ liệu (mili giây), để tính thống kê theo ngày. */
    loadedAt: state.loadedAt,
    refresh: load,
    replaceOrder,
  };
}
