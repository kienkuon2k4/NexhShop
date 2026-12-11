// Chạy: node --test src/lib/seo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { jsonForScript, productDescription, productJsonLd } = await import('./seo.ts');

const product = (extra = {}) => ({
  id: 'p1', slug: 'noi-chien', title: 'Nồi chiên', brand: 'Philips', shopName: 'Gia Dụng Việt', price: 1_000_000,
  bulletPoints: ['Dung tích 6.5L', 'Công suất 1700W'], image: '/api/v1/media/files/a/display.webp',
  inStock: true, stockQuantity: 5, reviewsCount: 0, rating: 0, ...extra,
});

test('mô tả lấy từ người bán, rút gọn ở ranh giới từ', () => {
  assert.equal(productDescription(product()), 'Dung tích 6.5L. Công suất 1700W');
  assert.equal(productDescription(product({ fullDescription: 'Nồi\n\n chiên   tốt' })), 'Nồi chiên tốt');
  assert.equal(productDescription(product({ bulletPoints: [] })), 'Mua Nồi chiên tại Gia Dụng Việt.');
  const long = productDescription(product({ fullDescription: 'từ '.repeat(200) }));
  assert.ok(long.length <= 160 && long.endsWith('từ…'), long);
});

test('dữ liệu có cấu trúc: giá, tình trạng hàng, ảnh và link tuyệt đối', () => {
  const data = productJsonLd(product(), 'https://shop.example');
  assert.deepEqual(data.image, ['https://shop.example/api/v1/media/files/a/display.webp']);
  assert.equal(data.offers['@type'], 'Offer');
  assert.equal(data.offers.price, 1_000_000);
  assert.equal(data.offers.url, 'https://shop.example/san-pham/noi-chien');
  assert.equal(data.offers.availability, 'https://schema.org/InStock');
  assert.equal(data.aggregateRating, undefined, 'chưa có đánh giá thì không khai báo sao');
});

test('giá flash sale, khoảng giá theo phân loại, hết hàng, sao đánh giá', () => {
  const variants = { name: 'Size', options: [{ label: 'S', price: 1_000_000 }, { label: 'L', price: 2_000_000 }] };
  const data = productJsonLd(product({ variants, isFlashSale: true, flashSalePrice: 500_000, stockQuantity: 0, reviewsCount: 3, rating: 4.5 }), 'https://shop.example');
  assert.equal(data.offers['@type'], 'AggregateOffer');
  assert.deepEqual([data.offers.lowPrice, data.offers.highPrice, data.offers.offerCount], [500_000, 1_000_000, 2]);
  assert.equal(data.offers.availability, 'https://schema.org/OutOfStock');
  assert.deepEqual([data.aggregateRating.ratingValue, data.aggregateRating.reviewCount], [4.5, 3]);
});

test('nội dung người bán nhập không thoát được khỏi thẻ <script>', () => {
  const json = jsonForScript(productJsonLd(product({ title: '</script><script>alert(1)</script>' }), 'https://shop.example'));
  assert.ok(!json.includes('</script>'));
  assert.equal(JSON.parse(json).name, '</script><script>alert(1)</script>');
});
