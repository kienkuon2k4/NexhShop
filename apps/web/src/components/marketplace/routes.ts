import type { ListingState } from '@/utils/catalog-filter';

export const BUYER_TABS = ['orders', 'chats', 'wishlist', 'addresses', 'profile', 'settings'] as const;
export const SELLER_TABS = ['overview', 'products', 'add', 'orders', 'chats', 'reviews', 'marketing', 'shop'] as const;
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

/** Các trang trợ giúp (nội dung ở app/(shop)/(cua-hang)/tro-giup). */
export const HELP_TOPICS = ['dat-hang', 'giao-hang', 'doi-tra', 'ban-hang', 'quy-che'] as const;
export type HelpTopic = typeof HELP_TOPICS[number];

/** Tham số URL của bước thanh toán trên trang giỏ hàng. */
export const CHECKOUT_STEP = { key: 'buoc', value: 'thanh-toan' } as const;

/** Đường dẫn các trang mua sắm. */
export const routes = {
  /** Trang chủ, hoặc danh sách sản phẩm đã lọc/tìm kiếm; bỏ trống là giá trị mặc định. */
  home: ({ q, category, sort, page, filters = {} }: Partial<ListingState> = {}) => withQuery('/', {
    q: q?.trim() || undefined,
    cat: category !== 'all' ? category : undefined,
    min: filters.minPrice?.toString(),
    max: filters.maxPrice?.toString(),
    rating: filters.minRating?.toString(),
    stock: filters.inStock && '1',
    mall: filters.mall && '1',
    sort: sort !== 'featured' && sort !== 'relevance' ? sort : undefined,
    page: page && page > 1 ? String(page) : undefined,
  }),
  product: (slug: string) => `/san-pham/${encodeURIComponent(slug)}`,
  /** Trang gian hàng của một người bán. */
  shop: (sellerId: string, { sort, page }: Partial<Pick<ListingState, 'sort' | 'page'>> = {}) =>
    withQuery(`/gian-hang/${encodeURIComponent(sellerId)}`, {
      sort: sort !== 'featured' ? sort : undefined,
      page: page && page > 1 ? String(page) : undefined,
    }),
  cart: '/gio-hang',
  checkout: `/gio-hang?${CHECKOUT_STEP.key}=${CHECKOUT_STEP.value}`,
  /** Kết quả của một lần đặt hàng (kèm mã thanh toán nếu là đơn trả trước). */
  placedOrders: (checkoutId: string) => `/dat-hang/${encodeURIComponent(checkoutId)}`,
  buyer: (tab?: BuyerTab) => withQuery('/tai-khoan', { tab }),
  seller: (tab?: SellerTab) => withQuery('/kenh-nguoi-ban', { tab }),
  admin: (tab?: AdminTab) => withQuery('/quan-tri', { tab }),
  help: (topic?: HelpTopic) => (topic ? `/tro-giup/${topic}` : '/tro-giup'),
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
