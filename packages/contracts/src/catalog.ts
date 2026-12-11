import { z } from 'zod';

export const productCategorySchema = z.enum(['giadung', 'thoitrang', 'dientu', 'phukien']);

const money = z.number().int('Giá phải là số nguyên (đồng).').positive('Giá phải lớn hơn 0.').max(10_000_000_000);
const stock = z.number().int().min(0, 'Tồn kho không được âm.').max(1_000_000);
// Ảnh là URL (ảnh tải lên đi qua service media); không nhận ảnh nhúng data: làm phình dữ liệu sản phẩm.
const imageUrl = z.string().trim().max(2000)
  .refine(url => /^(https?:\/\/|\/)/i.test(url), 'Ảnh phải là đường dẫn (tải ảnh lên bằng nút "Tải ảnh từ máy tính").');

/** Phân loại của sản phẩm (size, màu, phiên bản...). Mỗi phân loại một giá và một tồn kho riêng. */
export const productVariantsSchema = z.object({
  /** Tên nhóm phân loại: "Size", "Màu sắc"... */
  name: z.string().trim().min(1, 'Hãy đặt tên nhóm phân loại (vd. Size, Màu sắc).').max(50),
  options: z.array(z.object({
    label: z.string().trim().min(1, 'Tên phân loại không được để trống.').max(100),
    price: money,
    /**
     * Gửi lên: tồn kho ban đầu của phân loại mới (phân loại đang bán thì đổi qua /catalog/products/:id/stock).
     * API trả về: số còn bán được của phân loại.
     */
    stockQuantity: stock.optional(),
  })).min(1, 'Cần ít nhất một phân loại.').max(50, 'Tối đa 50 phân loại cho một sản phẩm.')
    .refine(options => new Set(options.map(option => option.label.toLowerCase())).size === options.length,
      'Tên các phân loại không được trùng nhau.'),
});
export type ProductVariants = z.infer<typeof productVariantsSchema>;

/** Đọc phân loại từ dữ liệu sản phẩm đã lưu; null nếu sản phẩm không có phân loại (hoặc dữ liệu cũ không hợp lệ). */
export function readVariants(value: unknown): ProductVariants | null {
  const parsed = productVariantsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Số còn bán được của phân loại đã chọn (chưa chọn: của cả sản phẩm); undefined nếu không biết. */
export function variantStock(product: { stockQuantity?: number; variants?: ProductVariants | null }, variant?: string | null) {
  return product.variants?.options.find(option => option.label === variant)?.stockQuantity ?? product.stockQuantity;
}

/** Giá niêm yết của sản phẩm: có phân loại thì là giá thấp nhất ("từ ..."). */
export function listedPrice(product: { price: number; variants?: ProductVariants | null }) {
  return product.variants ? Math.min(...product.variants.options.map(option => option.price)) : product.price;
}

/**
 * Sản phẩm người bán (hoặc quản trị viên khi duyệt) gửi lên.
 * Chỉ kiểm tra các trường server dùng; các trường hiển thị khác (ảnh, mô tả, thông số...) được giữ nguyên.
 * Server tự quyết sellerId (người bán). Flash sale và nhãn tài trợ chỉ đổi qua đăng ký flash sale / đẩy top.
 */
export const productInputSchema = z.looseObject({
  title: z.string().trim().min(3, 'Tên sản phẩm tối thiểu 3 ký tự.').max(300),
  slug: z.string().trim().min(1).max(300),
  category: productCategorySchema,
  price: money,
  originalPrice: money.optional(),
  /** Tồn kho ban đầu, chỉ dùng khi tạo mới; sau đó đổi qua /catalog/products/:id/stock. */
  stockQuantity: stock.optional(),
  shopName: z.string().trim().min(1).max(120).optional(),
  sellerId: z.string().min(1).max(100).optional(),
  image: imageUrl.optional(),
  gallery: z.array(imageUrl).max(12, 'Tối đa 12 ảnh cho một sản phẩm.').optional(),
  /** Có phân loại thì giá sản phẩm là giá thấp nhất trong các phân loại (server tự tính). */
  variants: productVariantsSchema.optional(),
});
export type ProductInput = z.input<typeof productInputSchema>;

/**
 * Sản phẩm như API trả về: toàn bộ dữ liệu hiển thị kèm các trường do server quản lý.
 * `stockQuantity` là số còn bán được (tồn kho trừ hàng đã giữ cho đơn chưa giao).
 */
export type ProductDto = Record<string, unknown> & {
  id: string;
  title: string;
  slug: string;
  category: z.infer<typeof productCategorySchema>;
  price: number;
  sellerId: string;
  shopName: string;
  isFlashSale: boolean;
  flashSalePrice?: number;
  flashSaleSlot?: string;
  /** Số suất giá flash sale còn lại (không có: không giới hạn). */
  flashSaleRemaining?: number;
  isSponsored: boolean;
  stockQuantity: number;
  inStock: boolean;
  lowStockThreshold: number;
  variants?: ProductVariants;
  /** Điểm trung bình và số đánh giá thật của người mua (0 khi chưa có). */
  rating: number;
  reviewsCount: number;
  /** Số đã bán thật: hàng đã bàn giao vận chuyển. */
  soldCount: number;
  /** Gian hàng chính hãng (do sàn xác nhận, người bán không tự đặt được). */
  isMall: boolean;
};

// ---------- Danh mục (lọc, sắp xếp, phân trang ở server) ----------

export const catalogSortSchema = z.enum(['featured', 'newest', 'best_selling', 'price_asc', 'price_desc', 'rating']);
export type CatalogSort = z.infer<typeof catalogSortSchema>;

/** Query của GET /catalog/products. Không kèm `limit` thì trả mọi sản phẩm khớp bộ lọc. */
export const catalogQuerySchema = z.object({
  /** Chỉ lấy các sản phẩm này (cách nhau bằng dấu phẩy), trả về theo đúng thứ tự đã nêu. */
  ids: z.string().max(10_500)
    .transform(value => [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(100)).max(100, 'Tối đa 100 sản phẩm mỗi lần.')).optional(),
  category: productCategorySchema.optional(),
  sellerId: z.string().trim().min(1).max(200).optional(),
  /** Chỉ sản phẩm đang chạy flash sale. */
  flash: z.enum(['1', 'true']).transform(() => true).optional(),
  /** Khoảng giá đang bán (giá flash sale nếu đang chạy). */
  minPrice: z.coerce.number().int().min(0).max(10_000_000_000).optional(),
  maxPrice: z.coerce.number().int().min(0).max(10_000_000_000).optional(),
  /** Điểm đánh giá trung bình tối thiểu; sản phẩm chưa có đánh giá thì không khớp. */
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  /** Chỉ sản phẩm còn bán được. */
  inStock: z.enum(['1', 'true']).transform(() => true).optional(),
  /** Chỉ sản phẩm của gian hàng chính hãng. */
  mall: z.enum(['1', 'true']).transform(() => true).optional(),
  sort: catalogSortSchema.default('newest'),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

/** Một trang danh mục; `total` là tổng số sản phẩm khớp bộ lọc. */
export type CatalogPageDto = { products: ProductDto[]; total: number };

/** Các khối của trang chủ. */
export type CatalogHomeDto = {
  featured: ProductDto[];
  flashSales: ProductDto[];
  categories: Array<{ category: z.infer<typeof productCategorySchema>; total: number; products: ProductDto[] }>;
};

export const adjustStockRequestSchema = z.object({
  /** Bắt buộc với sản phẩm có phân loại. */
  variant: z.string().trim().min(1).max(100).optional(),
  delta: z.number().int().min(-1_000_000).max(1_000_000).refine(value => value !== 0, 'Số lượng điều chỉnh phải khác 0.'),
});

export const lowStockThresholdRequestSchema = z.object({
  threshold: z.number().int().min(0).max(100_000),
});

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

// ---------- Tìm kiếm (service search) ----------

/** Dữ liệu một sản phẩm cần cho tìm kiếm, do core cung cấp qua API nội bộ. */
export type SearchProductDto = {
  id: string;
  title: string;
  brand: string;
  category: string;
  categoryName: string;
  shopName: string;
  sellerId: string;
  bulletPoints: string[];
  description: string;
  /** Giá đang bán (giá flash sale nếu đang chạy). */
  price: number;
  rating: number;
  isSponsored: boolean;
  isFlashSale: boolean;
  updatedAt: string;
};

export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).default(''),
  category: z.string().trim().max(50).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'rating']).default('relevance'),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

/** Kết quả tìm kiếm: id sản phẩm theo thứ tự liên quan; web lấy dữ liệu hiển thị từ danh mục. */
export type SearchResultDto = {
  query: string;
  ids: string[];
  total: number;
  /** Số kết quả theo ngành hàng (để lọc). */
  categories: Record<string, number>;
};
