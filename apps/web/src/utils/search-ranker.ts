import type { Product } from '@/types';

/**
 * Chuẩn hóa chuỗi tiếng Việt (chuyển chữ thường, bỏ dấu thanh, chuyển đ/Đ thành d)
 */
export function normalizeVietnamese(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .trim();
}

/**
 * Bảng từ điển ngữ nghĩa & từ đồng nghĩa (Semantic & Synonym Mapping)
 */
const SEMANTIC_DICTIONARY: Record<string, { category: string; keywords: string[] }> = {
  giadung: {
    category: 'giadung',
    keywords: [
      'nau', 'bep', 'chien', 'xay', 'com', 'chao', 'noi', 'am', 'dun', 'lau',
      'nuong', 'vi song', 'loc nuoc', 'hut bui', 'gia dung', 'nha bep', 'nau nuong',
      'noi com', 'noi chien', 'bep tu', 'bep dien', 'chao chong dinh', 'sinh to', 'may xay'
    ]
  },
  thoitrang: {
    category: 'thoitrang',
    keywords: [
      'giay', 'dep', 'sneaker', 'ao', 'quan', 'thoi trang', 'polo', 'nam', 'nu',
      'khoac', 'len', 'the thao', 'chay bo', 'gym', 'outfit', 'vai', 'cotton',
      'hoodie', 'so mi', 'vay', 'dam', 'quan jean', 'quan tay', 'giay the thao'
    ]
  },
  dientu: {
    category: 'dientu',
    keywords: [
      'tai nghe', 'loa', 'am thanh', 'bluetooth', 'khong day', 'dien thoai',
      'laptop', 'may tinh', 'cong nghe', 'thiet bi so', 'gaming', 'pin', 'sac',
      'cap', 'chuot', 'ban phim', 'man hinh', 'chong on', 'bass', 'sony', 'apple'
    ]
  },
  phukien: {
    category: 'phukien',
    keywords: [
      'balo', 'cap', 'tui', 'vi', 'vali', 'du lich', 'phu kien', 'deo cheo',
      'chong nuoc', 'dung laptop', 'that lung', 'vi da', 'cap sach', 'hoc sinh', 'cong so'
    ]
  }
};

export type RankedProduct = {
  product: Product;
  score: number;
  matchType: 'exact' | 'partial' | 'semantic';
};

/**
 * Thuật toán tính điểm liên quan và xếp hạng sản phẩm:
 * 1. Từ ngữ giống chính xác trong sản phẩm (Exact title/brand match) -> Điểm cao nhất
 * 2. Giống từng từ khóa (Word tokens match) -> Điểm thứ nhì
 * 3. Giống về ngữ nghĩa & nhóm danh mục (Semantic & intent match) -> Điểm thứ ba
 */
export function rankProducts(products: Product[], query: string): RankedProduct[] {
  const qRaw = query?.trim();
  if (!qRaw) return [];

  const qLower = qRaw.toLowerCase();
  const qNorm = normalizeVietnamese(qRaw);
  const qTokens = qNorm.split(/\s+/).filter(Boolean);

  const ranked: RankedProduct[] = [];

  for (const product of products) {
    let score = 0;
    let matchType: 'exact' | 'partial' | 'semantic' = 'semantic';

    const titleLower = product.title.toLowerCase();
    const titleNorm = normalizeVietnamese(product.title);

    const brandLower = (product.brand || '').toLowerCase();
    const brandNorm = normalizeVietnamese(product.brand || '');

    const catNameNorm = normalizeVietnamese(product.categoryName || '');
    const slugNorm = normalizeVietnamese(product.slug || '');
    const bulletsNorm = (product.bulletPoints || []).map(b => normalizeVietnamese(b)).join(' ');
    const descNorm = normalizeVietnamese(product.fullDescription || '');

    // -------------------------------------------------------------
    // CẤP 1: TỪ NGỮ GIỐNG CHÍNH XÁC TRONG SẢN PHẨM (EXACT MATCH)
    // -------------------------------------------------------------
    if (titleNorm.startsWith(qNorm) || titleLower.startsWith(qLower)) {
      score += 1200;
      matchType = 'exact';
    } else if (titleNorm.includes(qNorm) || titleLower.includes(qLower)) {
      score += 800;
      matchType = 'exact';
    }

    if (brandNorm.includes(qNorm) || brandLower.includes(qLower)) {
      score += 500;
      if (matchType !== 'exact') matchType = 'exact';
    }

    if (catNameNorm.includes(qNorm)) {
      score += 350;
    }

    // -------------------------------------------------------------
    // CẤP 2: KHỚP TỪNG TỪ KHÓA (WORD / TOKEN MATCH)
    // -------------------------------------------------------------
    let matchedTokenCount = 0;
    for (const token of qTokens) {
      if (titleNorm.includes(token)) {
        score += 80;
        matchedTokenCount++;
      } else if (brandNorm.includes(token)) {
        score += 50;
        matchedTokenCount++;
      } else if (catNameNorm.includes(token)) {
        score += 40;
        matchedTokenCount++;
      } else if (bulletsNorm.includes(token)) {
        score += 30;
      } else if (descNorm.includes(token)) {
        score += 20;
      }
    }

    // Thưởng lớn nếu tất cả các từ trong câu tìm kiếm đều xuất hiện trong tiêu đề
    if (qTokens.length > 1 && matchedTokenCount === qTokens.length) {
      score += 250;
      if (matchType === 'semantic') matchType = 'partial';
    } else if (matchedTokenCount > 0 && matchType === 'semantic') {
      matchType = 'partial';
    }

    // -------------------------------------------------------------
    // CẤP 3: KHỚP VỀ MẶT NGỮ NGHĨA & TỪ ĐỒNG NGHĨA (SEMANTIC MATCH)
    // -------------------------------------------------------------
    for (const [, dict] of Object.entries(SEMANTIC_DICTIONARY)) {
      const isProductInCategory = product.category === dict.category;
      
      // Kiểm tra xem từ khóa tìm kiếm có mang ý định/ngữ nghĩa của ngành hàng này không
      const semanticHit = dict.keywords.some(kw => qNorm.includes(kw) || kw.includes(qNorm));
      
      if (semanticHit) {
        if (isProductInCategory) {
          score += 160; // Ngữ nghĩa khớp chính xác với ngành hàng của sản phẩm
        } else if (titleNorm.includes(dict.category)) {
          score += 60;
        }
      }
    }

    // Ưu tiên phụ trợ: Sản phẩm được tài trợ (Sponsored Boost)
    if (product.isSponsored && score > 0) {
      score += 40;
    }

    // Ưu tiên phụ trợ: Đánh giá cao
    if (product.rating && product.rating > 0 && score > 0) {
      score += Math.round(product.rating * 4);
    }

    if (score > 0) {
      ranked.push({ product, score, matchType });
    }
  }

  // Sắp xếp giảm dần theo điểm số (Từ giống chính xác -> Giống từng phần -> Ngữ nghĩa tương đương)
  return ranked.sort((a, b) => b.score - a.score);
}

/**
 * Trả về danh sách Product đã được sắp xếp theo mức độ liên quan
 */
export function searchRankedProducts(products: Product[], query: string): Product[] {
  if (!query?.trim()) return products;
  return rankProducts(products, query).map(item => item.product);
}
