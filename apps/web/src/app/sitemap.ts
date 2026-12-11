import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { productCategorySchema } from '@nextshop/contracts';
import { HELP_TOPICS, routes } from '@/components/marketplace/routes';
import { getAllProducts } from '@/lib/catalog-server';
import { publicOrigin } from '@/lib/public-origin';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [origin, products] = await Promise.all([publicOrigin(), getAllProducts()]);
  const paths = [
    routes.home(),
    ...productCategorySchema.options.map(category => routes.home({ category })),
    ...products.map(product => routes.product(product.slug)),
    ...[...new Set(products.map(product => product.sellerId))].flatMap(id => (id ? routes.shop(id) : [])),
    routes.help(),
    ...HELP_TOPICS.map(topic => routes.help(topic)),
  ];
  return paths.map(path => ({ url: origin + path }));
}
