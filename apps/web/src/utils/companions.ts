import type { Product } from '@/types';

/**
 * Gợi ý sản phẩm mua kèm từ danh mục thật: ưu tiên cùng shop (gộp được một đơn, một lần phí ship),
 * rồi cùng ngành hàng; chỉ lấy hàng còn bán; trong mỗi nhóm xếp theo bán chạy, điểm đánh giá, số đánh giá.
 */
export function suggestCompanions(product: Product, catalog: Product[], limit = 2): Product[] {
  const tier = (candidate: Product) => {
    const sameShop = !!product.sellerId && candidate.sellerId === product.sellerId;
    const sameCategory = candidate.category === product.category;
    return sameShop && sameCategory ? 0 : sameShop ? 1 : sameCategory ? 2 : 3;
  };
  return catalog
    .filter(candidate => candidate.id !== product.id && candidate.inStock && (candidate.stockQuantity ?? 1) > 0)
    .filter(candidate => tier(candidate) < 3)
    .sort((a, b) =>
      tier(a) - tier(b)
      || Number(!!b.isBestSeller) - Number(!!a.isBestSeller)
      || b.rating - a.rating
      || b.reviewsCount - a.reviewsCount
      || a.id.localeCompare(b.id))
    .slice(0, limit);
}
