import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ListingSkeleton } from '@/components/home/skeletons';
import { routes } from '@/components/marketplace/routes';
import { ShopHeader } from '@/components/shop/ShopHeader';
import { ShopProducts } from '@/components/shop/ShopProducts';
import { ShopVouchers } from '@/components/shop/ShopVouchers';
import { getShop, getShopVouchers } from '@/lib/catalog-server';
import { parseListing } from '@/utils/catalog-filter';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load(params: Props['params']) {
  const { id } = await params;
  try {
    return await getShop(decodeURIComponent(id));
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

/** Trang gian hàng không có tìm kiếm và lọc ngành hàng: chỉ đọc ?sort và ?page. */
const listingOf = ({ sort, page }: Awaited<Props['searchParams']>) => parseListing({ sort, page });

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const shop = await load(params);
  if (!shop) return { title: 'Không tìm thấy gian hàng', robots: { index: false } };
  const { page } = listingOf(await searchParams);
  return {
    title: shop.shopName + (page > 1 ? ` - Trang ${page}` : ''),
    description: shop.description ?? `Các sản phẩm của ${shop.shopName} trên NextShop.`,
    alternates: { canonical: routes.shop(shop.sellerId, { page }) },
  };
}

export default function ShopPage(props: Props) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <ShopContent {...props} />
    </Suspense>
  );
}

async function ShopContent({ params, searchParams }: Props) {
  const shop = await load(params);
  if (!shop) notFound();
  const [vouchers, search] = await Promise.all([getShopVouchers(shop.sellerId), searchParams]);
  const state = listingOf(search);
  return (
    <div className="space-y-5">
      <ShopHeader shop={shop} />
      {vouchers.length > 0 && <ShopVouchers vouchers={vouchers} />}
      <Suspense key={JSON.stringify(state)} fallback={<ListingSkeleton />}>
        <ShopProducts sellerId={shop.sellerId} state={state} />
      </Suspense>
    </div>
  );
}
