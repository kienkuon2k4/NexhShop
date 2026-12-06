import type { SearchProductDto } from '@nextshop/contracts';

/** Chữ thường, bỏ dấu thanh, đ → d: "Nồi chiên" và "noi chien" thành cùng một chuỗi. */
export function normalizeVietnamese(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Từ khóa theo ý định mua của từng ngành hàng (chuyển từ bộ xếp hạng cũ ở web, utils/search-ranker.ts).
 * Ghi vào trường `intent` (ưu tiên thấp nhất): tìm "nấu ăn" vẫn ra đồ gia dụng dù tiêu đề không có chữ đó.
 */
export const CATEGORY_INTENT: Record<string, string[]> = {
  giadung: [
    'nau', 'bep', 'chien', 'xay', 'com', 'chao', 'noi', 'am', 'dun', 'lau', 'nuong', 'vi song', 'loc nuoc', 'hut bui',
    'gia dung', 'nha bep', 'nau nuong', 'nau an', 'noi com', 'noi chien', 'bep tu', 'bep dien', 'chao chong dinh',
    'sinh to', 'may xay',
  ],
  thoitrang: [
    'giay', 'dep', 'sneaker', 'ao', 'quan', 'thoi trang', 'polo', 'nam', 'nu', 'khoac', 'len', 'the thao', 'chay bo',
    'gym', 'outfit', 'vai', 'cotton', 'hoodie', 'so mi', 'vay', 'dam', 'quan jean', 'quan tay', 'giay the thao',
  ],
  dientu: [
    'tai nghe', 'loa', 'am thanh', 'bluetooth', 'khong day', 'dien thoai', 'laptop', 'may tinh', 'cong nghe',
    'thiet bi so', 'gaming', 'pin', 'sac', 'cap', 'chuot', 'ban phim', 'man hinh', 'chong on', 'bass',
  ],
  phukien: [
    'balo', 'cap', 'tui', 'vi', 'vali', 'du lich', 'phu kien', 'deo cheo', 'chong nuoc', 'dung laptop', 'that lung',
    'vi da', 'cap sach', 'hoc sinh', 'cong so',
  ],
};

/** Tài liệu trong Meilisearch: chữ đã chuẩn hóa để tìm, cộng các trường lọc/sắp xếp. */
export type SearchDocument = {
  id: string;
  title: string;
  brand: string;
  categoryName: string;
  shopName: string;
  bullets: string;
  description: string;
  intent: string;
  category: string;
  sellerId: string;
  price: number;
  rating: number;
  isSponsored: boolean;
  isFlashSale: boolean;
  updatedAt: number;
};

export function toDocument(product: SearchProductDto): SearchDocument {
  return {
    id: product.id,
    title: normalizeVietnamese(product.title),
    brand: normalizeVietnamese(product.brand),
    categoryName: normalizeVietnamese(product.categoryName),
    shopName: normalizeVietnamese(product.shopName),
    bullets: normalizeVietnamese(product.bulletPoints.join(' . ')),
    description: normalizeVietnamese(product.description),
    intent: (CATEGORY_INTENT[product.category] ?? []).join(' . '),
    category: product.category,
    sellerId: product.sellerId,
    price: product.price,
    rating: product.rating,
    isSponsored: product.isSponsored,
    isFlashSale: product.isFlashSale,
    updatedAt: Date.parse(product.updatedAt) || 0,
  };
}

/**
 * Cấu hình index. Thứ tự trường tìm kiếm thay cho các mức điểm của bộ xếp hạng cũ
 * (tiêu đề > thương hiệu > ngành hàng > shop > đặc điểm > mô tả > ý định).
 * Hai luật cuối giữ phần thưởng cũ: sản phẩm tài trợ, rồi đánh giá cao, xếp trước khi độ liên quan ngang nhau.
 */
export const INDEX_SETTINGS = {
  searchableAttributes: ['title', 'brand', 'categoryName', 'shopName', 'bullets', 'description', 'intent'],
  filterableAttributes: ['category', 'sellerId', 'price', 'isFlashSale'],
  sortableAttributes: ['price', 'rating'],
  rankingRules: ['words', 'typo', 'proximity', 'attribute', 'sort', 'exactness', 'isSponsored:desc', 'rating:desc'],
  displayedAttributes: ['id', 'category'],
  // Từ ngắn (sony, polo) phải gõ đúng, tránh ra kết quả nhiễu.
  typoTolerance: { minWordSizeForTypos: { oneTypo: 5, twoTypos: 9 } },
  pagination: { maxTotalHits: 10_000 },
};
