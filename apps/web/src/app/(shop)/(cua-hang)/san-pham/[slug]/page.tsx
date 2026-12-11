import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { routes } from '@/components/marketplace/routes';
import { ProductDetailView } from '@/components/pdp/ProductDetailView';
import { ProductSkeleton } from '@/components/pdp/ProductSkeleton';
import { countShopProducts, getCompanions, getProductBySlug } from '@/lib/catalog-server';
import { toCardProduct } from '@/lib/product';
import { publicOrigin } from '@/lib/public-origin';
import { jsonForScript, productDescription, productJsonLd } from '@/lib/seo';
import type { Product } from '@/types';

type Props = { params: Promise<{ slug: string }> };

async function load(params: Props['params']): Promise<Product | null> {
  const { slug } = await params;
  let decoded: string;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    return null;
  }
  return getProductBySlug(decoded);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load(params);
  if (!product) return { title: 'Không tìm thấy sản phẩm', robots: { index: false } };
  const description = productDescription(product);
  const url = routes.product(product.slug);
  return {
    title: product.title,
    description,
    alternates: { canonical: url },
    openGraph: { title: product.title, description, url, images: product.image ? [{ url: product.image, alt: product.title }] : undefined },
    twitter: { card: 'summary_large_image' },
  };
}

// Sản phẩm (giá, tồn kho) đổi liên tục và chỉ biết lúc có người xem, nên nội dung nằm trong <Suspense>.
export default function ProductPage({ params }: Props) {
  return (
    <Suspense fallback={<ProductSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: Props) {
  const product = await load(params);
  if (!product) notFound();
  const [companions, shopProductCount, origin] = await Promise.all([
    getCompanions(product), countShopProducts(product.sellerId), publicOrigin(),
  ]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonForScript(productJsonLd(product, origin)) }} />
      {/* key: sang sản phẩm khác thì ảnh và phân loại đang chọn về mặc định. */}
      <ProductDetailView key={product.id} product={product} companions={companions.map(toCardProduct)} shopProductCount={shopProductCount} />
    </>
  );
}
