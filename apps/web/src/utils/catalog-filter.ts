import type { Product } from '@/types';

/** Bộ lọc `?cat=` của trang chủ: 'all', 'flash' (đang flash sale có giá) hoặc mã ngành hàng. */
export function filterByCategory(products: Product[], category: string): Product[] {
  if (category === 'all') return products;
  if (category === 'flash') return products.filter(product => !!product.isFlashSale && !!product.flashSalePrice);
  return products.filter(product => product.category === category);
}
