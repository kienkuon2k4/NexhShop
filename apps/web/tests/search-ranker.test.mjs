import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rankProducts, searchRankedProducts } from '../src/utils/search-ranker.ts';

const SAMPLE_PRODUCTS = [
  {
    id: 'p1',
    title: 'Nồi Cơm Điện Tử Cao Tần Cuckoo 1.8L',
    brand: 'Cuckoo',
    category: 'giadung',
    categoryName: 'Gia Dụng & Bếp',
    bulletPoints: ['Lòng nồi chống dính', 'Nấu cơm ngon']
  },
  {
    id: 'p2',
    title: 'Nồi Chiên Không Dầu Điện Tử Philips 6.5L',
    brand: 'Philips',
    category: 'giadung',
    categoryName: 'Gia Dụng & Bếp',
    bulletPoints: ['Công nghệ Rapid Air', 'Chiên nướng không dầu']
  },
  {
    id: 'p3',
    title: 'Giày Thể Thao Sneaker Nam Chạy Bộ',
    brand: 'Nike',
    category: 'thoitrang',
    categoryName: 'Thời Trang & Sneaker',
    bulletPoints: ['Êm chân', 'Thoáng khí']
  },
  {
    id: 'p4',
    title: 'Tai Nghe Bluetooth Chống Ồn Sony WH-1000XM5',
    brand: 'Sony',
    category: 'dientu',
    categoryName: 'Điện Tử & Thiết Bị Số',
    bulletPoints: ['Chống ồn đỉnh cao', 'Pin 30h']
  }
];

describe('Search Ranker Priority Test Suite', () => {
  it('Ưu tiên từ ngữ giống chính xác lên trước (Exact match first)', () => {
    // Tìm "nồi chiên" -> p2 phải đứng trước p1
    const ranked = searchRankedProducts(SAMPLE_PRODUCTS, 'nồi chiên');
    assert.equal(ranked[0].id, 'p2');
  });

  it('Hỗ trợ tìm kiếm tiếng Việt không dấu (noi chien -> p2)', () => {
    const ranked = searchRankedProducts(SAMPLE_PRODUCTS, 'noi chien');
    assert.equal(ranked[0].id, 'p2');
  });

  it('Tìm theo ngữ nghĩa & ý định (Semantic search)', () => {
    // Tìm "nấu nướng" -> khớp các sản phẩm gia dụng (p1, p2)
    const ranked = searchRankedProducts(SAMPLE_PRODUCTS, 'nấu nướng');
    assert.ok(ranked.some(p => p.id === 'p1' || p.id === 'p2'));
    assert.ok(!ranked.some(p => p.id === 'p4')); // Không lẫn tai nghe
  });

  it('Tìm theo thương hiệu chính xác (Sony -> p4)', () => {
    const ranked = searchRankedProducts(SAMPLE_PRODUCTS, 'sony');
    assert.equal(ranked[0].id, 'p4');
  });
});
