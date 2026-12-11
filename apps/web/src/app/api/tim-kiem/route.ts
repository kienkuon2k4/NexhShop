import type { NextRequest } from 'next/server';
import { effectiveUnitPrice } from '@nextshop/contracts';
import { getListing } from '@/lib/catalog-server';
import { hasPriceRange } from '@/lib/product';
import type { Product } from '@/types';
import { parseListing } from '@/utils/catalog-filter';

export type SearchSuggestion = Pick<Product,
  'id' | 'slug' | 'title' | 'brand' | 'category' | 'categoryName' | 'image' | 'isSponsored' | 'isMall'> & {
  /** Giá đang bán (giá flash sale nếu đang chạy). */
  price: number;
  originalPrice?: number;
  /** Nhiều phân loại, giá khác nhau: `price` là giá thấp nhất. */
  fromPrice: boolean;
};
export type SearchSuggestionsResponse = { products: SearchSuggestion[]; total: number };

const MAX_SUGGESTIONS = 6;

function toSuggestion(product: Product): SearchSuggestion {
  const { id, slug, title, brand, category, categoryName, image, isSponsored, isMall } = product;
  const price = effectiveUnitPrice(product);
  const original = Math.max(product.originalPrice ?? 0, product.price);
  return {
    id, slug, title, brand, category, categoryName, image, isSponsored, isMall, price,
    originalPrice: original > price ? original : undefined,
    fromPrice: hasPriceRange(product),
  };
}

/** Gợi ý cho ô tìm kiếm: GET /api/tim-kiem?q=... */
export async function GET(request: NextRequest): Promise<Response> {
  const { q } = parseListing({ q: request.nextUrl.searchParams.get('q') ?? '' });
  if (!q) return Response.json({ products: [], total: 0 } satisfies SearchSuggestionsResponse);
  try {
    const listing = await getListing({ q, category: 'all', sort: 'relevance', page: 1, filters: {} }, MAX_SUGGESTIONS);
    return Response.json({ products: listing.products.map(toSuggestion), total: listing.total } satisfies SearchSuggestionsResponse);
  } catch (error) {
    console.warn('Không lấy được gợi ý tìm kiếm:', error);
    return Response.json({ error: 'Chưa tìm kiếm được.' }, { status: 503 });
  }
}
