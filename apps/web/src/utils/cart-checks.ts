import { effectiveUnitPrice, variantProblem, variantStock, type PricingLine } from '@nextshop/contracts';
import type { CartItem, Product } from '@/types';

/** Số lượng còn đặt được của phân loại (hoặc của sản phẩm không có phân loại). */
const stockOf = (product: Product, variant?: string) => (product.inStock ? variantStock(product, variant) ?? Infinity : 0);

/** Lý do từng dòng chưa đặt hàng được (cùng thứ tự với `items`); null là đặt được. */
export function cartProblems(items: CartItem[]): (string | null)[] {
  return items.map(({ product, quantity, selectedVariant }) => {
    if (stockOf(product) < 1) return 'Sản phẩm đã hết hàng. Hãy bỏ khỏi giỏ để đặt các sản phẩm khác.';
    const problem = variantProblem(product, selectedVariant);
    if (problem === 'VARIANT_REQUIRED') return 'Hãy chọn phân loại.';
    if (problem === 'VARIANT_UNAVAILABLE') {
      return product.variants
        ? `Phân loại "${selectedVariant}" không còn bán. Hãy chọn phân loại khác.`
        : 'Phân loại này không còn bán. Hãy bỏ khỏi giỏ rồi thêm lại sản phẩm.';
    }
    const stock = stockOf(product, selectedVariant);
    if (stock < 1) return `Phân loại "${selectedVariant}" đã hết hàng. Hãy chọn phân loại khác.`;
    if (quantity > stock) return `Chỉ còn ${stock} sản phẩm. Hãy giảm số lượng.`;
    return null;
  });
}

/** Số lượng tối đa của từng dòng (mỗi phân loại một dòng). */
export function lineLimits(items: CartItem[], maxPerLine: number): number[] {
  return items.map(({ product, selectedVariant }) => Math.max(1, Math.min(maxPerLine, stockOf(product, selectedVariant))));
}

/** Giỏ hàng ở dạng để tính tiền; server tính bằng cùng công thức. */
export const pricingLines = (items: CartItem[]): PricingLine[] => items.map(({ product, quantity, selectedVariant }) => ({
  sellerId: product.sellerId ?? '',
  unitPrice: effectiveUnitPrice(product, selectedVariant),
  quantity,
}));

/** Nhóm theo gian hàng (mỗi gian hàng một đơn, một phí vận chuyển), giữ thứ tự thêm vào giỏ. */
export function groupByShop(items: CartItem[]): Array<{ sellerId: string; shopName: string; indexes: number[] }> {
  const shops = new Map<string, { sellerId: string; shopName: string; indexes: number[] }>();
  items.forEach(({ product }, index) => {
    const sellerId = product.sellerId ?? '';
    const shop = shops.get(sellerId) ?? { sellerId, shopName: product.shopName || product.brand, indexes: [] };
    shop.indexes.push(index);
    shops.set(sellerId, shop);
  });
  return [...shops.values()];
}
