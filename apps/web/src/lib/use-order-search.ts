'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { replaceQuery } from '@/components/marketplace/routes';

const PARAM = 'don';

/** Ô tìm trong danh sách đơn. Link từ thông báo và email mang `?don=<mã đơn>` để mở sẵn đúng đơn đó. */
export function useOrderSearch(): [string, (value: string) => void] {
  const linked = useSearchParams().get(PARAM) ?? '';
  const [state, setState] = useState({ linked, query: linked });
  // Bấm một thông báo khác khi đang mở danh sách đơn.
  if (state.linked !== linked) setState({ linked, query: linked || state.query });
  const setQuery = (query: string) => {
    setState(current => ({ ...current, query }));
    if (linked) replaceQuery({ [PARAM]: undefined });
  };
  return [state.query, setQuery];
}
