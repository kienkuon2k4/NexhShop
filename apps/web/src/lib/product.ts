import type { ProductDto } from '@nextshop/contracts';
import type { Product } from '@/types';

const text = (value: unknown, fallback = '') => (typeof value === 'string' && value.trim() ? value : fallback);
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);

/**
 * Sản phẩm từ API sang kiểu giao diện. Các trường hiển thị do người bán gửi (thương hiệu, đặc điểm, ảnh...) không được
 * server kiểm tra nên có thể thiếu: điền giá trị an toàn để trang không vỡ.
 */
export function toUiProduct(dto: ProductDto): Product {
  const product = dto as unknown as Product;
  const image = text(product.image) || undefined;
  return {
    ...product,
    brand: text(product.brand, product.shopName ?? ''),
    categoryName: text(product.categoryName),
    image,
    gallery: list<string>(product.gallery).filter(url => typeof url === 'string' && url),
    bulletPoints: list<string>(product.bulletPoints).filter(point => typeof point === 'string'),
    specifications: list<{ label: string; value: string }>(product.specifications)
      .filter(spec => typeof spec?.label === 'string' && typeof spec?.value === 'string'),
  };
}

/** Bỏ các trường dài chỉ trang chi tiết dùng, để trang danh sách gửi về trình duyệt ít dữ liệu hơn. */
export const toCardProduct = (product: Product): Product =>
  ({ ...product, fullDescription: undefined, specifications: undefined, bulletPoints: [], gallery: undefined });

/** Còn hàng để đặt. */
export const isAvailable = (product: Pick<Product, 'inStock' | 'stockQuantity'>) =>
  product.inStock && product.stockQuantity !== 0;

/** Đang flash sale và có giá flash sale. */
export const isOnFlashSale = (product: Pick<Product, 'isFlashSale' | 'flashSalePrice'>) =>
  !!product.isFlashSale && !!product.flashSalePrice;

/** Các phân loại có nhiều mức giá: giá hiển thị khi chưa chọn là "Từ ...". */
export const hasPriceRange = (product: Pick<Product, 'variants'>) =>
  new Set(product.variants?.options.map(option => option.price)).size > 1;

/** % giảm giữa giá gạch ngang và giá bán; null nếu không giảm. */
export function discountPercent(original: number | undefined, price: number): number | null {
  if (!original || original <= price) return null;
  return Math.max(1, Math.round((1 - price / original) * 100));
}

/** Sản phẩm chỉ có một phân loại thì coi như đã chọn; nhiều phân loại thì người mua phải tự chọn. */
export const defaultVariant = (product: Pick<Product, 'variants'>) =>
  (product.variants?.options.length === 1 ? product.variants.options[0].label : undefined);
