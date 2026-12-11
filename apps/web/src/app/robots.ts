import type { MetadataRoute } from 'next';
import { publicOrigin } from '@/lib/public-origin';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await publicOrigin();
  return {
    // Trang riêng của từng người đã có thẻ noindex; ở đây chỉ chặn những đường dẫn không phải trang.
    rules: { userAgent: '*', allow: '/', disallow: '/api/' },
    sitemap: `${origin}/sitemap.xml`,
  };
}
