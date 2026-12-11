import { effectiveUnitPrice, type CatalogSort } from '@nextshop/contracts';
import type { Product } from '@/types';

export const CATEGORY_LABELS: Record<Product['category'], string> = {
  giadung: 'Gia Dụng & Bếp',
  thoitrang: 'Thời Trang & Sneaker',
  dientu: 'Điện Tử & Thiết Bị Số',
  phukien: 'Balo & Phụ Kiện',
};

export const isCategory = (value: string): value is Product['category'] => Object.hasOwn(CATEGORY_LABELS, value);

/** Bộ lọc `?cat=` của trang chủ: 'all', 'flash' (đang flash sale có giá) hoặc mã ngành hàng. */
export function filterByCategory(products: Product[], category: string): Product[] {
  if (category === 'all') return products;
  if (category === 'flash') return products.filter(product => !!product.isFlashSale && !!product.flashSalePrice);
  return products.filter(product => product.category === category);
}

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

export type ListingState = {
  /** Từ khóa tìm kiếm ('' là không tìm). */
  q: string;
  /** 'all', 'flash' hoặc mã ngành hàng. */
  category: string;
  sort: ListingSort;
  /** Trang hiện tại, từ 1. */
  page: number;
};

type RawParam = string | string[] | undefined;
const first = (value: RawParam) => (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** Đọc ?q, ?cat, ?sort, ?page của trang chủ; giá trị lạ thì về mặc định. */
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
  };
}

/** Trang chủ đầy đủ (banner, flash sale, nổi bật); ngược lại là trang danh sách đã lọc hoặc tìm kiếm. */
export const isLanding = ({ q, category, sort, page }: ListingState) =>
  !q && category === 'all' && sort === sortOptions('')[0] && page === 1;
