export const BUYER_TABS = ['orders', 'addresses', 'profile', 'settings'] as const;
export const SELLER_TABS = ['overview', 'products', 'add', 'orders', 'marketing'] as const;
export const SELLER_SUBTABS = ['boost', 'flashsale', 'vouchers'] as const;
export const ADMIN_TABS = ['pending', 'active_shops', 'analytics', 'live_chat', 'moderation', 'flash_sales', 'payments'] as const;

export type BuyerTab = typeof BUYER_TABS[number];
export type SellerTab = typeof SELLER_TABS[number];
export type SellerSubTab = typeof SELLER_SUBTABS[number];
export type AdminTab = typeof ADMIN_TABS[number];

/** Giá trị query hợp lệ thuộc danh sách cho trước, ngược lại undefined. */
export function pick<T extends string>(allowed: readonly T[], value: string | null): T | undefined {
  return allowed.includes(value as T) ? value as T : undefined;
}

const withQuery = (path: string, query: Record<string, string | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
};

/** Đường dẫn các trang mua sắm. */
export const routes = {
  home: ({ cat, q }: { cat?: string; q?: string } = {}) =>
    withQuery('/', { q: q?.trim() || undefined, cat: cat !== 'all' ? cat : undefined }),
  product: (slug: string) => `/san-pham/${encodeURIComponent(slug)}`,
  cart: '/gio-hang',
  buyer: (tab?: BuyerTab) => withQuery('/tai-khoan', { tab }),
  seller: '/kenh-nguoi-ban',
  admin: '/quan-tri',
};

/**
 * Ghi tab đang mở lên URL (để F5 / chia sẻ link giữ đúng tab) mà không tải lại trang.
 * Next.js đồng bộ history.replaceState với router nên useSearchParams cập nhật theo.
 */
export function replaceQuery(changes: Record<string, string | undefined>) {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(changes)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const search = params.toString();
  const next = search ? `?${search}` : window.location.pathname;
  if (window.location.search !== (search ? `?${search}` : '')) window.history.replaceState(null, '', next);
}
