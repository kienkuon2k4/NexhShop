'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { ProductDetailView } from '@/components/pdp/ProductDetailView';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { PageLoading, StoreFrame } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';

export function ProductView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const shop = useMarketplace();
  const product = shop.productsList.find(p => p.slug === decodeURIComponent(slug));

  // Danh mục tạm (trước khi tải xong từ core) có thể chưa có sản phẩm mới đăng.
  if (!product && !shop.catalogLoaded) return <PageLoading />;

  return (
    <StoreFrame>
      {product ? (
        <ProductDetailView
          key={product.id}
          product={product}
          catalog={shop.productsList}
          onAddToCart={shop.addToCart}
          onBuyNow={shop.buyNow}
          onBackToHome={() => router.push(routes.home())}
          onAddReview={shop.addReview}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <h1 className="text-base font-black text-slate-900">Không tìm thấy sản phẩm</h1>
          <p className="text-xs text-slate-500">Sản phẩm có thể đã ngừng bán hoặc đường dẫn không đúng.</p>
          <button
            onClick={() => router.push(routes.home())}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Về trang chủ
          </button>
        </div>
      )}
    </StoreFrame>
  );
}
