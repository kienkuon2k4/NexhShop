import React from 'react';
import Link from 'next/link';
import { Package, X } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';
import { getListing } from '@/lib/catalog-server';
import { CATEGORY_LABELS, hasFilters, isLanding, sortOptions, type ListingState } from '@/utils/catalog-filter';
import { Pagination } from './Pagination';
import { ProductCard } from './ProductCard';
import { ProductFilters } from './ProductFilters';
import { SortSelect } from './SortSelect';

/** 4 hàng x 5 cột trên màn hình rộng. */
export const PAGE_SIZE = 20;
export const CARD_SIZES = '(min-width: 1024px) 260px, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw';

const PILLS = [
  { category: 'all', label: 'Tất Cả Sản Phẩm' },
  { category: 'flash', label: '⚡ Flash Sale' },
  { category: 'giadung', label: `🍳 ${CATEGORY_LABELS.giadung}` },
  { category: 'thoitrang', label: `👗 ${CATEGORY_LABELS.thoitrang}` },
  { category: 'dientu', label: `📱 ${CATEGORY_LABELS.dientu}` },
  { category: 'phukien', label: `🎒 ${CATEGORY_LABELS.phukien}` },
];

/** Tên danh sách đang xem, dùng cho tiêu đề trên trang và thẻ <title>. */
export function listingTitle({ q, category }: Pick<ListingState, 'q' | 'category'>) {
  if (q) return `Kết quả tìm kiếm cho “${q}”`;
  if (category === 'flash') return 'Flash Sale đang diễn ra';
  if (category in CATEGORY_LABELS) return CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS];
  return 'Tất cả sản phẩm';
}

/** Danh sách sản phẩm theo bộ lọc trên URL, dựng ở server (mỗi trang chỉ tải đúng số sản phẩm cần hiện). */
export async function ProductListing({ state }: { state: ListingState }) {
  const { products, total, source } = await getListing(state, PAGE_SIZE);
  const landing = isLanding(state);
  const Heading = landing ? 'h2' : 'h1';

  return (
    <section className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 sm:space-y-5 text-xs">
      <div className="space-y-3 border-b border-slate-100 pb-3 sm:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading className="text-sm sm:text-base font-black text-slate-900">{listingTitle(state)}</Heading>
            <p className="text-slate-500 mt-0.5">
              {total} sản phẩm
              {source === 'fallback' && ' · Máy chủ tìm kiếm đang bận, kết quả có thể kém chính xác hơn'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {state.q && (
              <Link
                href={routes.home({ category: state.category, filters: state.filters })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>Xóa tìm kiếm</span>
              </Link>
            )}
            <SortSelect value={state.sort} options={sortOptions(state.q).map(sort => ({ sort, href: routes.home({ ...state, sort, page: 1 }) }))} />
          </div>
        </div>
        <nav aria-label="Lọc theo ngành hàng" className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full custom-scroll">
          {PILLS.map(pill => (
            <Link
              key={pill.category}
              href={routes.home({ ...state, category: pill.category, page: 1 })}
              aria-current={state.category === pill.category ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap ${
                state.category === pill.category ? 'bg-amber-400 text-slate-950 shadow-xs font-black' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {pill.label}
            </Link>
          ))}
        </nav>
        <ProductFilters state={state} />
      </div>

      {products.length === 0 ? (
        <EmptyListing state={state} total={total} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
          {products.map((product, index) => (
            <ProductCard key={product.id} product={product} sizes={CARD_SIZES} eager={!landing && index < 5} />
          ))}
        </div>
      )}
      <Pagination page={state.page} pageSize={PAGE_SIZE} total={total} hrefOf={page => routes.home({ ...state, page })} />
    </section>
  );
}

function EmptyListing({ state, total }: { state: ListingState; total: number }) {
  const [title, text] = total > 0
    ? ['Trang này không có sản phẩm', 'Danh sách ngắn hơn số trang bạn mở.']
    : hasFilters(state) ? ['Không có sản phẩm nào khớp bộ lọc', 'Hãy nới khoảng giá hoặc bỏ bớt bộ lọc.']
    : state.category === 'flash' && !state.q
      ? ['Chưa có flash sale nào đang diễn ra', 'Quay lại sau nhé!']
      : ['Không tìm thấy sản phẩm nào phù hợp', 'Hãy thử từ khóa khác hoặc bỏ bộ lọc ngành hàng.'];
  return (
    <div className="py-16 text-center text-slate-400 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 space-y-2">
      <Package className="w-10 h-10 text-slate-300 mx-auto" />
      <p className="font-bold text-slate-700 text-sm">{title}</p>
      <p className="text-slate-500 max-w-sm mx-auto">{text}</p>
      <Link
        href={total > 0 ? routes.home({ ...state, page: 1 }) : hasFilters(state) ? routes.home({ ...state, filters: {}, page: 1 }) : routes.home()}
        className="inline-block mt-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
      >
        {total > 0 ? 'Về trang đầu' : hasFilters(state) ? 'Xóa bộ lọc' : 'Xem tất cả sản phẩm'}
      </Link>
    </div>
  );
}
