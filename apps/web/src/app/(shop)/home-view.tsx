'use client';

import { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { CardQuad } from '@/components/home/CardQuad';
import { HeroBanner } from '@/components/home/HeroBanner';
import { ProductGrid } from '@/components/home/ProductGrid';
import { ProductSlider } from '@/components/home/ProductSlider';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { StoreFrame } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { useProductSearch } from '@/lib/use-product-search';

export function HomeView() {
  const router = useRouter();
  const params = useSearchParams();
  const shop = useMarketplace();
  const searchQuery = params.get('q') ?? '';
  const selectedCategory = params.get('cat') || 'all';

  // Có từ khóa: thứ tự theo service search (dự phòng: xếp hạng cục bộ). Sau đó lọc theo ngành hàng.
  const { results: searchResults } = useProductSearch(shop.productsList, searchQuery);
  const filteredProducts = useMemo(() => {
    const list = searchQuery.trim() ? searchResults : shop.productsList;
    return selectedCategory === 'all' ? list : list.filter(p => p.category === selectedCategory);
  }, [shop.productsList, searchResults, selectedCategory, searchQuery]);

  return (
    <StoreFrame searchQuery={searchQuery}>
      <div className="space-y-6">
        {searchQuery.trim() ? (
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  Kết quả tìm kiếm cho: <span className="text-amber-600">&ldquo;{searchQuery}&rdquo;</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tìm thấy <strong className="text-slate-800">{filteredProducts.length}</strong> sản phẩm phù hợp
                </p>
              </div>
            </div>
            <button
              onClick={() => router.push(routes.home({ cat: selectedCategory }))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
            >
              <X className="w-3.5 h-3.5" />
              <span>Xóa tìm kiếm / Hiện tất cả</span>
            </button>
          </div>
        ) : (
          <>
            <HeroBanner
              onExploreDeals={() => shop.openProduct('noi-chien-khong-dau-philips-6-5l')}
              onSelectCategory={shop.selectCategory}
            />
            <CardQuad onSelectProduct={shop.openProduct} onSelectCategory={shop.selectCategory} />
            <ProductSlider products={filteredProducts} onSelectProduct={shop.openProduct} onAddToCart={shop.addToCart} />
          </>
        )}

        <ProductGrid
          products={filteredProducts}
          selectedCategory={selectedCategory}
          onSelectCategory={shop.selectCategory}
          onSelectProduct={shop.openProduct}
          onAddToCart={shop.addToCart}
        />
      </div>
    </StoreFrame>
  );
}
