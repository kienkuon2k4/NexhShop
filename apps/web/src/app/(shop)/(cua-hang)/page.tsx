import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { Suspense } from 'react';
import { ProductListing, listingTitle } from '@/components/catalog/ProductListing';
import { CardQuad } from '@/components/home/CardQuad';
import { HeroBanner } from '@/components/home/HeroBanner';
import { ProductSlider } from '@/components/home/ProductSlider';
import { CardsSkeleton, ListingSkeleton } from '@/components/home/skeletons';
import { routes } from '@/components/marketplace/routes';
import { getHomeSections } from '@/lib/catalog-server';
import { hasFilters, isLanding, parseListing } from '@/utils/catalog-filter';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const state = parseListing(await searchParams);
  if (isLanding(state)) return { alternates: { canonical: routes.home() } };
  const title = listingTitle(state) + (state.page > 1 ? ` - Trang ${state.page}` : '');
  // Trang kết quả tìm kiếm, trang đang lọc không đưa lên Google; trang ngành hàng thì có.
  if (state.q || hasFilters(state)) return { title, robots: { index: false, follow: true } };
  return { title, alternates: { canonical: routes.home({ category: state.category, page: state.page }) } };
}

// Bộ lọc (?q, ?cat, ?sort, ?page, ?min...) đọc từ URL lúc có người xem nên phần nội dung nằm trong <Suspense>.
export default function HomePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<div className="space-y-6"><CardsSkeleton /><ListingSkeleton /></div>}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeContent({ searchParams }: Props) {
  const state = parseListing(await searchParams);
  return (
    <div className="space-y-6">
      {isLanding(state) && (
        <>
          <HeroBanner />
          <Suspense fallback={<CardsSkeleton />}>
            <Highlights />
          </Suspense>
        </>
      )}
      {/* key: đổi bộ lọc hoặc trang thì hiện khung chờ ngay, không đứng yên ở danh sách cũ. */}
      <Suspense key={JSON.stringify(state)} fallback={<ListingSkeleton />}>
        <ProductListing state={state} />
      </Suspense>
    </div>
  );
}

async function Highlights() {
  const sections = await getHomeSections().catch(error => {
    unstable_rethrow(error);
    // Vẫn còn danh sách sản phẩm bên dưới: thiếu khối nổi bật không đáng để cả trang báo lỗi.
    console.warn('Không tải được các khối trang chủ:', error);
    return null;
  });
  if (!sections) return null;
  return (
    <>
      <CardQuad categories={sections.categories} flashSales={sections.flashSales} />
      <ProductSlider title="Sản Phẩm Nổi Bật" products={sections.featured} />
    </>
  );
}
