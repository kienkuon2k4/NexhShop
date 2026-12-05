'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { coreApi } from '@/lib/core-api';

/**
 * Đọc một danh sách từ core và tự làm mới định kỳ (để thấy thay đổi từ phía người dùng khác, ví dụ admin vừa duyệt).
 * `path` null: không gọi API, trả về giá trị ban đầu. `select` lấy dữ liệu cần dùng từ JSON trả về.
 */
export function useCoreResource<T>(path: string | null, select: (data: never) => T, initial: T, pollMs = 10_000) {
  const [state, setState] = useState<{ path: string | null; data: T }>({ path: null, data: initial });
  const selectRef = useRef(select);
  useEffect(() => { selectRef.current = select; });

  const refresh = useCallback(async () => {
    if (!path) return;
    const data = await coreApi<never>(path);
    setState({ path, data: selectRef.current(data) });
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    const tick = () => refresh().catch(error => { if (active) console.warn(`Không tải được ${path}:`, error); });
    tick();
    const timer = setInterval(tick, pollMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, pollMs, refresh]);

  return { data: state.path === path && path ? state.data : initial, refresh };
}
