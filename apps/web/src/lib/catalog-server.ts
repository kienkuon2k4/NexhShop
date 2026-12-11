import 'server-only';

import { cache } from 'react';
import { cacheLife } from 'next/cache';
import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { connection } from 'next/server';
import type {
  ApiError, CatalogHomeDto, CatalogPageDto, CatalogSort, ProductDto, PublicShopDto, SearchResultDto, VoucherDto,
} from '@nextshop/contracts';
import type { Product } from '@/types';
import { hasFilters, sortProducts, type ListingState } from '@/utils/catalog-filter';
import { suggestCompanions } from '@/utils/companions';
import { searchRankedProducts } from '@/utils/search-ranker';
import { gatewayUrl } from './gateway-url';
import { isAvailable, toCardProduct, toUiProduct } from './product';

// Danh mục cho các trang dựng ở server (trang chủ, trang sản phẩm, gợi ý tìm kiếm, sitemap): gọi thẳng API Gateway.

const TIMEOUT_MS = 8_000;

/** Gateway trả lỗi. Không kết nối được thì là lỗi của fetch. */
class GatewayError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function getJson<T>(path: string, requestHeaders?: Record<string, string>): Promise<T> {
  const response = await fetch(`${gatewayUrl()}${path}`, {
    cache: 'no-store', headers: requestHeaders, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null) as ApiError | null;
    throw new GatewayError(response.status, error?.error?.message ?? `${path} trả về mã ${response.status}`);
  }
  return await response.json() as T;
}

/** Gọi gateway trong lúc phục vụ một người xem: kèm IP của họ để gateway giới hạn tần suất theo từng người. */
async function gateway<T>(path: string): Promise<T> {
  const forwardedFor = (await headers()).get('x-forwarded-for');
  return getJson<T>(path, forwardedFor ? { 'x-forwarded-for': forwardedFor } : undefined);
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.set(key, String(value));
  return search.toString();
};

type CatalogParams = {
  ids?: string; category?: string; sellerId?: string; flash?: '1'; minPrice?: number; maxPrice?: number; minRating?: number;
  inStock?: '1'; mall?: '1'; sort?: CatalogSort; limit?: number; offset?: number;
};

async function listProducts(params: CatalogParams): Promise<{ products: Product[]; total: number }> {
  const page = await gateway<CatalogPageDto>(`/catalog/products?${query(params)}`);
  return { products: page.products.map(toUiProduct), total: page.total };
}

// ---------- Trang sản phẩm ----------

/** Sản phẩm theo slug; null nếu không có (hoặc đã ngừng bán). Gọi nhiều lần trong một lần dựng trang chỉ tải một lần. */
export const getProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  try {
    const { product } = await gateway<{ product: ProductDto }>(`/catalog/products/by-slug/${encodeURIComponent(slug)}`);
    return toUiProduct(product);
  } catch (error) {
    if (error instanceof GatewayError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

/** Sản phẩm gợi ý mua kèm. Không tải được thì bỏ qua khối gợi ý, không làm hỏng trang. */
export async function getCompanions(product: Product, limit = 2): Promise<Product[]> {
  const candidates = await Promise.all([
    product.sellerId ? listProducts({ sellerId: product.sellerId, sort: 'best_selling', limit: 20 }) : null,
    listProducts({ category: product.category, sort: 'best_selling', limit: 20 }),
  ]).catch(error => {
    unstable_rethrow(error);
    console.warn('Không tải được gợi ý mua kèm:', error);
    return [];
  });
  const unique = new Map(candidates.flatMap(page => page?.products ?? []).map(candidate => [candidate.id, candidate]));
  return suggestCompanions(product, [...unique.values()].filter(isAvailable), limit).map(toCardProduct);
}

/** Số sản phẩm gian hàng đang bán (0 nếu không tải được). */
export async function countShopProducts(sellerId: string | undefined): Promise<number> {
  if (!sellerId) return 0;
  return listProducts({ sellerId, limit: 1 }).then(page => page.total).catch(error => {
    unstable_rethrow(error);
    return 0;
  });
}

// ---------- Trang gian hàng ----------

/** Gian hàng; null nếu không có. */
export const getShop = cache(async (sellerId: string): Promise<PublicShopDto | null> => {
  try {
    return (await gateway<{ shop: PublicShopDto }>(`/shops/${encodeURIComponent(sellerId)}`)).shop;
  } catch (error) {
    if (error instanceof GatewayError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

/** Một trang sản phẩm của gian hàng. */
export async function getShopProducts(sellerId: string, { sort, page }: Pick<ListingState, 'sort' | 'page'>, pageSize: number) {
  const { products, total } = await listProducts({
    sellerId, sort: sort === 'relevance' ? undefined : sort, limit: pageSize, offset: (page - 1) * pageSize,
  });
  return { products: products.map(toCardProduct), total };
}

/** Mã giảm giá gian hàng đang phát. Không tải được thì bỏ qua, không làm hỏng trang. */
export async function getShopVouchers(sellerId: string): Promise<VoucherDto[]> {
  return gateway<{ vouchers: VoucherDto[] }>('/vouchers').then(
    ({ vouchers }) => vouchers.filter(voucher => voucher.sellerId === sellerId),
    error => {
      unstable_rethrow(error);
      console.warn('Không tải được mã giảm giá của gian hàng:', error);
      return [];
    });
}

// ---------- Trang chủ và danh sách sản phẩm ----------

export type HomeSections = {
  featured: Product[];
  flashSales: Product[];
  categories: Array<{ category: Product['category']; total: number; products: Product[] }>;
};

/** Các khối trang chủ giống nhau với mọi người: giữ lại 30 giây để lượt xem sau không phải hỏi lại core. */
async function loadHomeSections(): Promise<HomeSections> {
  'use cache';
  cacheLife({ stale: 30, revalidate: 30, expire: 600 });
  const home = await getJson<CatalogHomeDto>('/catalog/home');
  const cards = (products: ProductDto[]) => products.map(product => toCardProduct(toUiProduct(product)));
  return {
    featured: cards(home.featured),
    flashSales: cards(home.flashSales),
    categories: home.categories.map(section => ({ ...section, products: cards(section.products) })),
  };
}

export async function getHomeSections(): Promise<HomeSections> {
  // Lúc build web chưa có gateway để hỏi: chỉ tải khi có người xem.
  await connection();
  return loadHomeSections();
}

/** Một trang danh sách. `source`: từ danh mục, service search, hay bộ xếp hạng dự phòng khi search gián đoạn. */
export type Listing = { products: Product[]; total: number; source: 'catalog' | 'search' | 'fallback' };

/** Danh sách sản phẩm theo trạng thái trên URL (xem parseListing): danh mục, hoặc kết quả tìm kiếm khi có từ khóa. */
export async function getListing(state: ListingState, pageSize: number): Promise<Listing> {
  const listing = await (state.q ? searchListing(state, pageSize) : catalogListing(state, pageSize));
  return { ...listing, products: listing.products.map(toCardProduct) };
}

const categoryParam = (category: string) => (category === 'all' || category === 'flash' ? undefined : category);

/** Ngành hàng và bộ lọc trên URL thành tham số của danh mục. */
const filterParams = ({ category, filters }: ListingState): CatalogParams => ({
  category: categoryParam(category),
  flash: category === 'flash' ? '1' : undefined,
  minPrice: filters.minPrice,
  maxPrice: filters.maxPrice,
  minRating: filters.minRating,
  inStock: filters.inStock && '1',
  mall: filters.mall && '1',
});

async function catalogListing(state: ListingState, pageSize: number): Promise<Listing> {
  const { sort, page } = state;
  const listing = await listProducts({
    ...filterParams(state),
    sort: sort === 'relevance' ? undefined : sort,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return { ...listing, source: 'catalog' };
}

/**
 * Service search quyết định sản phẩm nào khớp và thứ tự; dữ liệu hiển thị (giá, tồn kho) luôn lấy từ danh mục.
 * Search gián đoạn thì xếp hạng trên toàn danh mục, nên ô tìm kiếm không "chết" theo.
 */
async function searchListing(state: ListingState, pageSize: number): Promise<Listing> {
  const { q, category, sort, page } = state;
  const start = (page - 1) * pageSize;
  const slice = (products: Product[]) => ({ products: products.slice(start, start + pageSize), total: products.length });
  // Search không biết giá flash sale, tồn kho, điểm đánh giá (đổi liên tục): lấy một lượt nhiều kết quả rồi để danh mục lọc.
  const refine = category === 'flash' || hasFilters(state);
  let result: SearchResultDto;
  try {
    result = await gateway<SearchResultDto>(`/search?${query({
      q, category: categoryParam(category), sort, limit: refine ? 100 : pageSize, offset: refine ? 0 : start,
    })}`);
  } catch (error) {
    // Lỗi nội bộ của Next (bản dựng tạm dừng ở đây), không phải service search gián đoạn.
    unstable_rethrow(error);
    // Gõ tìm quá nhanh (429) thì báo lỗi, không dồn thêm tải sang danh mục.
    if (error instanceof GatewayError && error.status < 500) throw error;
    console.warn('Service search gián đoạn, xếp hạng trên danh mục:', error);
    const { products } = await listProducts(filterParams(state));
    return { ...slice(sortProducts(searchRankedProducts(products, q), sort)), source: 'fallback' };
  }
  const ids = result.ids.join(',');
  const found = ids ? (await listProducts(refine ? { ...filterParams(state), ids } : { ids })).products : [];
  return refine
    ? { ...slice(found), source: 'search' }
    : { products: found, total: result.total, source: 'search' };
}

// ---------- Sitemap ----------

/** Mọi sản phẩm đang bán (cho sitemap). */
export async function getAllProducts(): Promise<Product[]> {
  return (await listProducts({})).products;
}
