'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CoreApiError, coreApi } from '@/lib/core-api';

/**
 * Đọc một danh sách từ core và tự làm mới định kỳ (để thấy thay đổi từ phía người dùng khác, ví dụ admin vừa duyệt).
 * `path` null: không gọi API, trả về giá trị ban đầu. `select` lấy dữ liệu cần dùng từ JSON trả về.
 * `ready`: đã tải được ít nhất một lần; `error`: lỗi của lần tải gần nhất (dữ liệu tải trước đó vẫn giữ).
 */
export function useCoreResource<T>(path: string | null, select: (data: never) => T, initial: T, pollMs = 10_000) {
  const [state, setState] = useState<{ path: string | null; data: T }>({ path: null, data: initial });
  const [failure, setFailure] = useState<{ path: string; error: CoreApiError } | null>(null);
  const selectRef = useRef(select);
  useEffect(() => { selectRef.current = select; });

  const refresh = useCallback(async () => {
    if (!path) return;
    const data = await coreApi<never>(path);
    setState({ path, data: selectRef.current(data) });
    setFailure(null);
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    const tick = () => refresh().catch(error => {
      if (!active) return;
      console.warn(`Không tải được ${path}:`, error);
      if (error instanceof CoreApiError) setFailure({ path, error });
    });
    tick();
    const timer = setInterval(tick, pollMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, pollMs, refresh]);

  const ready = !!path && state.path === path;
  return { data: ready ? state.data : initial, ready, error: failure && failure.path === path ? failure.error : null, refresh };
}
