import { z } from 'zod';

export const productCategorySchema = z.enum(['giadung', 'thoitrang', 'dientu', 'phukien']);

const money = z.number().int('Giá phải là số nguyên (đồng).').positive('Giá phải lớn hơn 0.').max(10_000_000_000);
const stock = z.number().int().min(0, 'Tồn kho không được âm.').max(1_000_000);
// Ảnh là URL (ảnh tải lên đi qua service media); không nhận ảnh nhúng data: làm phình dữ liệu sản phẩm.
const imageUrl = z.string().trim().max(2000)
  .refine(url => /^(https?:\/\/|\/)/i.test(url), 'Ảnh phải là đường dẫn (tải ảnh lên bằng nút "Tải ảnh từ máy tính").');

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
};

export const adjustStockRequestSchema = z.object({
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
