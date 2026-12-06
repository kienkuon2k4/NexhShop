'use client';

import { useEffect, useMemo, useState } from 'react';
import type { SearchResultDto } from '@nextshop/contracts';
import type { Product } from '@/types';
import { searchRankedProducts } from '@/utils/search-ranker';

type Remote = { key: string; ids: string[] } | { key: string; failed: true };

/**
 * Tìm sản phẩm bằng service search (Meilisearch: có dấu/không dấu, sai chính tả nhẹ).
 * Trong lúc chờ, hoặc khi service search tạm gián đoạn, dùng bộ xếp hạng cục bộ trên danh mục đã tải,
 * nên ô tìm kiếm không bao giờ "chết" theo service search.
 * Dữ liệu hiển thị (giá, tồn kho) luôn lấy từ danh mục; search chỉ quyết định thứ tự.
 */
export function useProductSearch(products: Product[], query: string, options: { limit?: number; debounceMs?: number } = {}) {
  const { limit = 100, debounceMs = 0 } = options;
  const q = query.trim();
  const key = `${q}\u0000${limit}`;
  const [remote, setRemote] = useState<Remote | null>(null);

  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/v1/search?${new URLSearchParams({ q, limit: String(limit) })}`, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) throw new Error(`search ${response.status}`);
        const data = await response.json() as SearchResultDto;
        setRemote({ key, ids: data.ids });
      } catch {
        if (!controller.signal.aborted) setRemote({ key, failed: true });
      }
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, key, limit, debounceMs]);

  return useMemo(() => {
    if (!q) return { results: [] as Product[], source: 'none' as const };
    if (remote?.key === key && 'ids' in remote) {
      const byId = new Map(products.map(product => [product.id, product]));
      const results = remote.ids.map(id => byId.get(id)).filter((product): product is Product => Boolean(product));
      return { results, source: 'search' as const };
    }
    return { results: searchRankedProducts(products, q).slice(0, limit), source: 'local' as const };
  }, [q, key, limit, products, remote]);
}
