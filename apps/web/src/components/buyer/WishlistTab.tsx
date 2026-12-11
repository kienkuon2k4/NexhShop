'use client';

import React from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { ProductCard } from '@/components/catalog/ProductCard';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';

/** Sản phẩm yêu thích, lưu theo tài khoản nên thiết bị nào cũng thấy. */
export function WishlistTab() {
  const { wishlist } = useMarketplace();
  if (!wishlist.loaded) return <ContentLoading label="Đang tải danh sách yêu thích..." />;
  if (!wishlist.products.length) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-3">
        <Heart className="w-12 h-12 text-slate-300 mx-auto" />
        <p className="font-bold text-slate-800 text-base">Chưa có sản phẩm yêu thích</p>
        <p className="text-slate-500">Bấm hình trái tim ở sản phẩm bạn thích để lưu vào đây.</p>
        <Link href={routes.home()} className="inline-block px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl">Xem sản phẩm</Link>
      </div>
    );
  }
  return (
    <section aria-label="Sản phẩm yêu thích" className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
        {wishlist.products.map(product => (
          <ProductCard key={product.id} product={product} sizes="(min-width: 1024px) 260px, (min-width: 640px) 33vw, 50vw" />
        ))}
      </div>
    </section>
  );
}
