import { effectiveUnitPrice, type CatalogSort } from '@nextshop/contracts';
import type { Product } from '@/types';

export const CATEGORY_LABELS: Record<Product['category'], string> = {
  giadung: 'Gia Dụng & Bếp',
  thoitrang: 'Thời Trang & Sneaker',
  dientu: 'Điện Tử & Thiết Bị Số',
  phukien: 'Balo & Phụ Kiện',
};

export const isCategory = (value: string): value is Product['category'] => Object.hasOwn(CATEGORY_LABELS, value);

// ---------- Trạng thái danh sách sản phẩm trên URL ----------

export type ListingSort = CatalogSort | 'relevance';

export const SORT_LABELS: Record<ListingSort, string> = {
  relevance: 'Liên quan nhất',
  featured: 'Nổi bật',
  newest: 'Mới nhất',
  best_selling: 'Bán chạy',
  price_asc: 'Giá thấp đến cao',
  price_desc: 'Giá cao đến thấp',
  rating: 'Đánh giá cao',
};

/** Các cách sắp xếp dùng được (cách đầu là mặc định); tìm kiếm chỉ có những cách service search hỗ trợ. */
export const sortOptions = (q: string): ListingSort[] => (q
  ? ['relevance', 'price_asc', 'price_desc', 'rating']
  : ['featured', 'newest', 'best_selling', 'price_asc', 'price_desc', 'rating']);

/** Sắp xếp kết quả tìm kiếm khi không lấy được từ service search. */
export function sortProducts(products: Product[], sort: ListingSort): Product[] {
  const compare: Partial<Record<ListingSort, (a: Product, b: Product) => number>> = {
    price_asc: (a, b) => effectiveUnitPrice(a) - effectiveUnitPrice(b),
    price_desc: (a, b) => effectiveUnitPrice(b) - effectiveUnitPrice(a),
    rating: (a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount,
  };
  return compare[sort] ? [...products].sort(compare[sort]) : products;
}

/** Bộ lọc đang bật; không bật thì không có khóa. */
export type ListingFilters = {
  minPrice?: number;
  maxPrice?: number;
  /** Điểm đánh giá tối thiểu, 1-5. */
  minRating?: number;
  inStock?: true;
  /** Chỉ gian hàng chính hãng. */
  mall?: true;
};

/** Các khoảng giá chọn nhanh. */
export const PRICE_RANGES: { label: string; minPrice?: number; maxPrice?: number }[] = [
  { label: 'Dưới 500K', maxPrice: 500_000 },
  { label: '500K - 1 triệu', minPrice: 500_000, maxPrice: 1_000_000 },
  { label: '1 - 3 triệu', minPrice: 1_000_000, maxPrice: 3_000_000 },
  { label: 'Trên 3 triệu', minPrice: 3_000_000 },
];

export type ListingState = {
  /** Từ khóa tìm kiếm ('' là không tìm). */
  q: string;
  /** 'all', 'flash' hoặc mã ngành hàng. */
  category: string;
  sort: ListingSort;
  /** Trang hiện tại, từ 1. */
  page: number;
  filters: ListingFilters;
};

type RawParam = string | string[] | undefined;
const first = (value: RawParam) => (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

const MAX_PRICE = 10_000_000_000;

function parseFilters(params: Record<string, RawParam>): ListingFilters {
  const price = (value: RawParam) => {
    const raw = first(value);
    const number = /^\d{1,11}$/.test(raw) ? Number(raw) : 0;
    return number > 0 && number <= MAX_PRICE ? number : undefined;
  };
  // Nhập ngược (từ 500K đến 100K) thì đổi chỗ.
  const prices = [price(params.min), price(params.max)];
  const [minPrice, maxPrice] = prices[0] && prices[1] && prices[0] > prices[1] ? [prices[1], prices[0]] : prices;
  const rating = first(params.rating);
  return {
    ...(minPrice ? { minPrice } : {}),
    ...(maxPrice ? { maxPrice } : {}),
    ...(/^[1-5]$/.test(rating) ? { minRating: Number(rating) } : {}),
    ...(first(params.stock) === '1' ? { inStock: true as const } : {}),
    ...(first(params.mall) === '1' ? { mall: true as const } : {}),
  };
}

export const hasFilters = ({ filters }: Pick<ListingState, 'filters'>) => Object.keys(filters).length > 0;

/** Đọc ?q, ?cat, ?sort, ?page và bộ lọc (?min, ?max, ?rating, ?stock, ?mall) của trang chủ; giá trị lạ thì về mặc định. */
export function parseListing(params: Record<string, RawParam>): ListingState {
  const q = first(params.q).slice(0, 200);
  const category = first(params.cat);
  const sorts = sortOptions(q);
  const sort = sorts.find(option => option === first(params.sort)) ?? sorts[0];
  const page = Number(first(params.page));
  return {
    q,
    category: category === 'flash' || isCategory(category) ? category : 'all',
    sort,
    page: Number.isInteger(page) && page >= 1 && page <= 500 ? page : 1,
    filters: parseFilters(params),
  };
}

/** Trang chủ đầy đủ (banner, flash sale, nổi bật); ngược lại là trang danh sách đã lọc hoặc tìm kiếm. */
export const isLanding = ({ q, category, sort, page, filters }: ListingState) =>
  !q && category === 'all' && sort === sortOptions('')[0] && page === 1 && !hasFilters({ filters });
