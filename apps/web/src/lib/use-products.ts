'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CatalogPageDto } from '@nextshop/contracts';
import type { Product } from '@/types';
import { coreApi } from './core-api';
import { toUiProduct } from './product';

/** Dữ liệu mới nhất của các sản phẩm (tối đa 100); sản phẩm đã ngừng bán thì không có trong kết quả. */
export async function fetchProducts(ids: readonly string[]): Promise<Product[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const { products } = await coreApi<CatalogPageDto>(`/catalog/products?${new URLSearchParams({ ids: unique.join(',') })}`);
  return products.map(toUiProduct);
}

const toMap = (products: Product[]): ReadonlyMap<string, Product> => new Map(products.map(product => [product.id, product]));

/**
 * Theo dõi các sản phẩm (giá, tồn kho, flash sale): tải ngay, rồi làm mới định kỳ khi tab đang mở.
 * - `ready`: đã tải xong đúng danh sách id hiện tại, nên id không có trong `products` là sản phẩm đã ngừng bán.
 * - `failed`: lần tải gần nhất lỗi (dữ liệu cũ vẫn giữ).
 * - `seed`: đưa sẵn sản phẩm vừa biết (vd. vừa bấm thêm vào giỏ) để hiển thị ngay, không chờ tải.
 * - `refresh`: tải lại ngay (vd. server báo giá vừa đổi).
 */
export function useProducts(ids: readonly string[], pollMs = 15_000) {
  const key = [...new Set(ids)].sort().join(',');
  const [loaded, setLoaded] = useState<{ key: string; products: ReadonlyMap<string, Product> }>(
    { key: '', products: new Map() });
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!key) return;
    let active = true;
    const load = async () => {
      try {
        const products = toMap(await fetchProducts(key.split(',')));
        if (!active) return;
        setLoaded({ key, products });
        setFailed(false);
      } catch (error) {
        if (!active) return;
        console.warn('Không tải được sản phẩm:', error);
        setFailed(true);
      }
    };
    const loadIfVisible = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    const timer = setInterval(loadIfVisible, pollMs);
    document.addEventListener('visibilitychange', loadIfVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', loadIfVisible);
    };
  }, [key, pollMs, version]);

  const seed = useCallback((product: Product) => {
    setLoaded(current => ({ ...current, products: new Map(current.products).set(product.id, product) }));
  }, []);

  const refresh = useCallback(() => setVersion(current => current + 1), []);

  // Danh sách rỗng (vd. vừa xóa hết giỏ) thì không có gì để tải.
  return { products: loaded.products, ready: !key || loaded.key === key, failed, seed, refresh };
}
