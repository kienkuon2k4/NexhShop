import { effectiveUnitPrice, type ProductVariants } from '@nextshop/contracts';
import type { Product } from '@/types';

/** Đoạn mô tả ngắn cho thẻ <meta name="description">: mô tả của người bán, hoặc các đặc điểm nổi bật. */
export function productDescription(product: Pick<Product, 'title' | 'fullDescription' | 'bulletPoints' | 'shopName' | 'brand'>, max = 160) {
  const text = (product.fullDescription || product.bulletPoints.join('. ')).replace(/\s+/g, ' ').trim()
    || `Mua ${product.title} tại ${product.shopName || product.brand || 'NextShop'}.`;
  if (text.length <= max) return text;
  // Cắt ở ranh giới từ.
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

const prices = (product: Product, variants: ProductVariants) =>
  variants.options.map(option => effectiveUnitPrice(product, option.label));

/** Dữ liệu có cấu trúc (schema.org) để Google hiện giá, tình trạng hàng và sao đánh giá trong kết quả tìm kiếm. */
export function productJsonLd(product: Product, origin: string) {
  const absolute = (url: string) => new URL(url, origin).href;
  const images = (product.gallery?.length ? product.gallery : product.image ? [product.image] : []).filter(url => URL.canParse(url, origin));
  const inStock = product.inStock && product.stockQuantity !== 0;
  const offer = {
    priceCurrency: 'VND',
    availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`,
    url: absolute(`/san-pham/${encodeURIComponent(product.slug)}`),
    ...(product.shopName ? { seller: { '@type': 'Organization', name: product.shopName } } : {}),
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: productDescription(product, 5_000),
    sku: product.id,
    ...(images.length ? { image: images.map(absolute) } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    ...(product.reviewsCount > 0
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewsCount } }
      : {}),
    offers: product.variants
      ? {
        '@type': 'AggregateOffer', ...offer,
        lowPrice: Math.min(...prices(product, product.variants)),
        highPrice: Math.max(...prices(product, product.variants)),
        offerCount: product.variants.options.length,
      }
      : { '@type': 'Offer', ...offer, price: effectiveUnitPrice(product) },
  };
}

/** Chuỗi JSON an toàn để đặt trong thẻ <script>: nội dung do người bán nhập không đóng được thẻ. */
export const jsonForScript = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
