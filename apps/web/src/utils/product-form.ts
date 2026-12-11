import type { Product } from '@/types';
import { CATEGORY_LABELS } from './catalog-filter.ts';
import { validatePrice, validateProductTitle, validateStock } from './validators.ts';

export const MAX_IMAGES = 12;
export const MAX_VARIANTS = 50;

/** Nội dung form sản phẩm, đúng như chữ người bán đang gõ. */
export type ProductFormValues = {
  title: string;
  brand: string;
  category: Product['category'];
  images: string[];
  /** Nhiều phân loại thì giá và tồn kho nhập theo từng phân loại, không dùng `price` và `stock`. */
  hasVariants: boolean;
  variantName: string;
  variants: { label: string; price: string; stock: string }[];
  price: string;
  originalPrice: string;
  stock: string;
  bulletPoints: string;
  description: string;
};

/** Nội dung hợp lệ để gửi lên server. */
export type ProductDraft = Pick<Product, 'title' | 'brand' | 'category' | 'categoryName' | 'price' | 'bulletPoints'>
  & Required<Pick<Product, 'gallery'>>
  & Pick<Product, 'originalPrice' | 'image' | 'variants' | 'fullDescription'>
  & { stock: number };

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  title: '', brand: '', category: 'giadung', images: [], hasVariants: false, variantName: '', variants: [], price: '',
  originalPrice: '', stock: '', bulletPoints: '', description: '',
};

export const productFormOf = (product: Product): ProductFormValues => ({
  title: product.title,
  brand: product.brand,
  category: product.category,
  images: [...new Set(product.gallery?.length ? product.gallery : product.image ? [product.image] : [])],
  hasVariants: !!product.variants,
  variantName: product.variants?.name ?? '',
  variants: product.variants?.options.map(option => ({
    label: option.label, price: String(option.price), stock: String(option.stockQuantity ?? ''),
  })) ?? [],
  price: String(product.price),
  originalPrice: product.originalPrice ? String(product.originalPrice) : '',
  stock: String(product.stockQuantity ?? 0),
  bulletPoints: product.bulletPoints?.join('\n') ?? '',
  description: product.fullDescription ?? '',
});

/** Lý do giá không hợp lệ, hoặc null. */
function priceProblem(text: string): string | null {
  const check = validatePrice(text);
  if (!check.isValid) return check.message!;
  return Number.isInteger(Number(text)) ? null : 'Giá phải là số nguyên (đồng).';
}

/** Lý do tồn kho không hợp lệ, hoặc null. */
function stockProblem(text: string): string | null {
  if (!text.trim()) return 'Hãy nhập số lượng tồn kho.';
  const check = validateStock(text);
  return check.isValid ? null : check.message!;
}

/** Phân loại hợp lệ, hoặc chuỗi báo lỗi đầu tiên. */
function readVariants(form: ProductFormValues) {
  const name = form.variantName.trim();
  if (!name) return 'Hãy đặt tên nhóm phân loại (vd. Size, Màu sắc).';
  if (!form.variants.length) return 'Hãy thêm ít nhất một phân loại, hoặc tắt "Có nhiều phân loại".';
  if (form.variants.length > MAX_VARIANTS) return `Tối đa ${MAX_VARIANTS} phân loại cho một sản phẩm.`;
  const seen = new Set<string>();
  const options = [];
  for (const [index, variant] of form.variants.entries()) {
    const label = variant.label.trim();
    if (!label) return `Phân loại thứ ${index + 1} chưa có tên.`;
    if (seen.has(label.toLowerCase())) return `Phân loại "${label}" bị trùng.`;
    seen.add(label.toLowerCase());
    const problem = priceProblem(variant.price);
    if (problem) return `Phân loại "${label}": ${problem}`;
    const invalidStock = stockProblem(variant.stock);
    if (invalidStock) return `Phân loại "${label}": ${invalidStock}`;
    options.push({ label, price: Number(variant.price), stockQuantity: Number(variant.stock) });
  }
  return { name, options };
}

/** Kiểm tra form; trả về nội dung để gửi lên server, hoặc lỗi đầu tiên gặp phải. */
export function readProductForm(form: ProductFormValues, shopName: string): { draft: ProductDraft } | { error: string } {
  const title = validateProductTitle(form.title);
  if (!title.isValid) return { error: title.message! };
  if (form.images.length > MAX_IMAGES) return { error: `Tối đa ${MAX_IMAGES} ảnh cho một sản phẩm.` };

  const variants = form.hasVariants ? readVariants(form) : undefined;
  if (typeof variants === 'string') return { error: variants };
  const problem = variants ? null : priceProblem(form.price);
  if (problem) return { error: problem };
  const price = variants ? Math.min(...variants.options.map(option => option.price)) : Number(form.price);

  const originalPrice = form.originalPrice.trim() ? Number(form.originalPrice) : undefined;
  if (originalPrice !== undefined) {
    const invalid = priceProblem(form.originalPrice);
    if (invalid) return { error: `Giá gốc: ${invalid}` };
    if (originalPrice <= price) return { error: 'Giá gốc phải cao hơn giá bán. Hãy để trống nếu không giảm giá.' };
  }

  const invalidStock = variants ? null : stockProblem(form.stock);
  if (invalidStock) return { error: invalidStock };

  return {
    draft: {
      title: form.title.trim(),
      brand: form.brand.trim() || shopName,
      category: form.category,
      categoryName: CATEGORY_LABELS[form.category],
      price,
      originalPrice,
      variants,
      image: form.images[0],
      gallery: form.images,
      bulletPoints: form.bulletPoints.split('\n').map(line => line.trim()).filter(Boolean),
      fullDescription: form.description.trim() || undefined,
      stock: variants ? variants.options.reduce((sum, option) => sum + option.stockQuantity, 0) : Number(form.stock),
    },
  };
}

/**
 * Các thay đổi tồn kho cần gửi khi sửa sản phẩm đang bán: phần chênh lệch so với số lúc mở form, để không ghi đè hàng
 * vừa được giữ cho đơn mới. Phân loại mới không có ở đây (server lấy số ban đầu khi lưu nội dung).
 */
export function stockChanges(base: Product, draft: ProductDraft): { variant?: string; delta: number }[] {
  if (!draft.variants) return [{ delta: draft.stock - (base.stockQuantity ?? 0) }].filter(change => change.delta !== 0);
  return draft.variants.options.flatMap(option => {
    const before = base.variants?.options.find(item => item.label === option.label)?.stockQuantity;
    const delta = before === undefined ? 0 : (option.stockQuantity ?? 0) - before;
    return delta ? [{ variant: option.label, delta }] : [];
  });
}

/** Bản gửi duyệt của sản phẩm đang bán, với tồn kho hiện tại của sản phẩm. */
export function withLiveStock(entry: Product, live: Product): Product {
  const stockOf = (label: string) => live.variants?.options.find(option => option.label === label)?.stockQuantity;
  return {
    ...entry,
    stockQuantity: live.stockQuantity,
    ...(entry.variants ? {
      variants: {
        ...entry.variants,
        options: entry.variants.options.map(option => ({ ...option, stockQuantity: stockOf(option.label) ?? option.stockQuantity })),
      },
    } : {}),
  };
}

/** Đường dẫn của sản phẩm mới, từ tên sản phẩm; thêm `suffix` để không trùng sản phẩm khác. */
export function slugOf(title: string, suffix: string) {
  const words = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
  return words ? `${words}-${suffix}` : suffix;
}
