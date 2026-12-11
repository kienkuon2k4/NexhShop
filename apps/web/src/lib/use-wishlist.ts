'use client';

import { useEffect, useMemo, useState } from 'react';
import type { WishlistDto } from '@nextshop/contracts';
import { notify } from '@/lib/notify';
import type { Product } from '@/types';
import { coreApi } from './core-api';
import { toUiProduct } from './product';

/** Sản phẩm yêu thích của người đang đăng nhập (lưu ở tài khoản nên thiết bị nào cũng thấy). */
export function useWishlist(userId: string | null | undefined) {
  const [state, setState] = useState<{ userId: string | null; products: Product[]; loaded: boolean }>(
    { userId: null, products: [], loaded: false });
  const isMine = !!userId && state.userId === userId;
  const products = isMine ? state.products : [];
  const loaded = isMine && state.loaded;
  const ids = useMemo(() => new Set(isMine ? state.products.map(product => product.id) : []), [isMine, state.products]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const load = () => coreApi<WishlistDto>('/me/wishlist')
      .then(list => { if (active) setState({ userId, products: list.products.map(toUiProduct), loaded: true }); })
      .catch(error => { if (active) console.warn('Không tải được danh sách yêu thích:', error); });
    void load();
    // Quay lại tab thì tải lại: thiết bị khác có thể vừa thêm, hoặc giá vừa đổi.
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  /** Lưu hoặc bỏ lưu. Giao diện đổi ngay; server từ chối thì trả lại như cũ. */
  const toggle = async (product: Product) => {
    if (!userId) return;
    const saved = ids.has(product.id);
    const apply = (save: boolean) => setState(current => {
      const others = (current.userId === userId ? current.products : []).filter(other => other.id !== product.id);
      return { userId, products: save ? [product, ...others] : others, loaded: current.userId === userId && current.loaded };
    });
    apply(!saved);
    try {
      await coreApi(`/me/wishlist/${encodeURIComponent(product.id)}`, { method: saved ? 'DELETE' : 'PUT' });
      notify.success(saved ? 'Đã bỏ khỏi danh sách yêu thích.' : 'Đã lưu vào danh sách yêu thích.', { key: 'wishlist' });
    } catch (error) {
      apply(saved);
      notify.error(error, 'Không lưu được sản phẩm yêu thích.', { key: 'wishlist' });
    }
  };

  return { products, loaded, has: (productId: string) => ids.has(productId), count: ids.size, toggle };
}
