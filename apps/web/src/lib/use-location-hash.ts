'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
const readHash = () => window.location.hash;
const serverHash = () => null;

/**
 * Phần sau dấu # của URL; null khi dựng ở server. Token trong link gửi qua email nằm ở đây nên không bao giờ bị gửi lên
 * máy chủ trong request tải trang hay header Referer.
 */
export const useLocationHash = () => useSyncExternalStore(subscribe, readHash, serverHash);

/** Giá trị `#token=...` của URL; null khi dựng ở server. */
export function useHashToken() {
  const hash = useLocationHash();
  return hash === null ? null : new URLSearchParams(hash.slice(1)).get('token') ?? '';
}
