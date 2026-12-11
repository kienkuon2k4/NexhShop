'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, BadgeCheck, Search, Sparkles, X } from 'lucide-react';
import type { SearchSuggestion, SearchSuggestionsResponse } from '@/app/api/tim-kiem/route';
import { routes } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import { formatVND } from '@/utils/format';
import { normalizeVietnamese } from '@/utils/search-ranker';

const DEBOUNCE_MS = 200;

/** Ô tìm kiếm: gõ thì hiện gợi ý, bấm Tìm hoặc Enter thì mở trang kết quả. */
export function SearchBox() {
  return (
    <Suspense fallback={<SearchForm urlQuery="" />}>
      <SearchFormFromUrl />
    </Suspense>
  );
}

function SearchFormFromUrl() {
  const pathname = usePathname();
  const params = useSearchParams();
  return <SearchForm urlQuery={pathname === '/' ? params.get('q') ?? '' : ''} />;
}

type Suggestions = SearchSuggestionsResponse & { query: string; failed: boolean };

function useSuggestions(query: string, enabled: boolean) {
  const [result, setResult] = useState<Suggestions | null>(null);
  useEffect(() => {
    if (!query || !enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/tim-kiem?${new URLSearchParams({ q: query })}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Gợi ý tìm kiếm trả về mã ${response.status}`);
        setResult({ ...await response.json() as SearchSuggestionsResponse, query, failed: false });
      } catch {
        if (!controller.signal.aborted) setResult({ products: [], total: 0, query, failed: true });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, enabled]);
  // Đang tải từ khóa mới thì vẫn giữ kết quả cũ trên màn hình cho đỡ nhấp nháy.
  return { result: query ? result : null, loading: !!query && result?.query !== query };
}

function SearchForm({ urlQuery }: { urlQuery: string }) {
  const router = useRouter();
  const containerRef = useRef<HTMLFormElement>(null);
  const [input, setInput] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  const query = input.trim();
  const { result, loading } = useSuggestions(query, open);

  // Từ khóa trên URL đổi (tìm kiếm mới, về trang chủ) thì ô tìm kiếm hiện theo.
  const [syncedQuery, setSyncedQuery] = useState(urlQuery);
  if (urlQuery !== syncedQuery) {
    setSyncedQuery(urlQuery);
    setInput(urlQuery);
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setOpen(false);
    router.push(routes.home({ q: query }));
  };
  const clear = () => {
    setInput('');
    setOpen(false);
    if (urlQuery) router.push(routes.home());
  };

  return (
    <form ref={containerRef} onSubmit={submit} role="search" className="w-full sm:flex-1 sm:max-w-2xl relative min-w-0">
      <div className="flex items-center h-10 md:h-11 rounded-2xl bg-white shadow-sm border border-transparent focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/30 overflow-hidden transition px-2">
        <input
          type="text"
          value={input}
          onFocus={() => setOpen(!!query)}
          onChange={event => {
            setInput(event.target.value);
            setOpen(!!event.target.value.trim());
          }}
          placeholder="Tìm kiếm sản phẩm, thương hiệu..."
          aria-label="Tìm kiếm sản phẩm"
          maxLength={200}
          className="flex-1 h-full px-2.5 text-xs sm:text-sm text-slate-900 outline-none placeholder:text-slate-400 bg-transparent font-medium min-w-0"
        />
        {input && (
          <button
            type="button"
            onClick={clear}
            className="w-6 h-6 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition shrink-0 mr-1 cursor-pointer"
            title="Xóa tìm kiếm"
            aria-label="Xóa tìm kiếm"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          className="ml-1 h-7 sm:h-8 px-3.5 sm:px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs flex items-center gap-1.5 transition shrink-0 shadow-sm cursor-pointer"
          aria-label="Tìm"
        >
          <Search className="w-3.5 h-3.5 stroke-[3]" />
          <span className="hidden sm:inline">Tìm</span>
        </button>
      </div>

      {open && query && (
        <div className={`absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden divide-y divide-slate-100 max-h-[460px] flex flex-col text-xs ${loading && result ? 'opacity-70' : ''}`}>
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 font-extrabold text-slate-800 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-amber-500" />
            <span>Gợi ý sản phẩm{result && !result.failed ? ` (${result.total})` : ''}</span>
          </div>
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {!result ? (
              <p className="p-6 text-center text-slate-400">Đang tìm...</p>
            ) : result.failed ? (
              <p className="p-6 text-center text-slate-500">Chưa lấy được gợi ý. Bấm <strong>Tìm</strong> để xem kết quả.</p>
            ) : result.products.length === 0 ? (
              <div className="p-6 text-center space-y-1">
                <p className="font-bold text-slate-700">Không tìm thấy sản phẩm nào phù hợp</p>
                <p className="text-[11px] text-slate-400">Thử từ khóa khác như &ldquo;nồi chiên&rdquo;, &ldquo;giày&rdquo;, &ldquo;tai nghe&rdquo;...</p>
              </div>
            ) : result.products.map(product => (
              <SuggestionRow key={product.id} product={product} query={result.query} onOpen={() => setOpen(false)} />
            ))}
          </div>
          {!!result?.total && (
            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-amber-700 font-bold flex items-center justify-between transition cursor-pointer"
            >
              <span>Xem tất cả <strong>{result.total}</strong> kết quả cho &ldquo;{query}&rdquo;</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </form>
  );
}

/** Không từ nào của từ khóa có trong tên hay thương hiệu: tìm ra nhờ ngành hàng, mô tả. */
function isSemanticMatch(product: SearchSuggestion, query: string) {
  const text = normalizeVietnamese(`${product.title} ${product.brand}`);
  return !normalizeVietnamese(query).split(/\s+/).filter(Boolean).some(token => text.includes(token));
}

function SuggestionRow({ product, query, onOpen }: { product: SearchSuggestion; query: string; onOpen: () => void }) {
  return (
    <Link
      href={routes.product(product.slug)}
      onClick={onOpen}
      className="p-3 hover:bg-amber-50/60 transition flex items-center justify-between gap-3 group"
    >
      <span className="flex items-center gap-3 min-w-0">
        <span className="relative w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
          <ProductImage src={product.image} alt="" sizes="44px" category={product.category} />
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 flex-wrap">
            {product.isSponsored && (
              <span className="bg-amber-400 text-slate-950 text-[9px] font-black px-1.5 rounded flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5 fill-slate-950" /> Tài Trợ
              </span>
            )}
            {product.isMall && (
              <span className="bg-rose-600 text-white text-[9px] font-black px-1.5 rounded flex items-center gap-0.5">
                <BadgeCheck className="w-2.5 h-2.5" /> Chính Hãng
              </span>
            )}
            <span className="text-[10px] text-slate-400 font-semibold">{product.brand}</span>
          </span>
          <span className="block font-bold text-slate-900 group-hover:text-amber-700 truncate mt-0.5" title={product.title}>
            {product.title}
          </span>
          <span className="block text-[10px] text-slate-500 mt-0.5">
            Ngành hàng: <span className="text-slate-700 font-medium">{product.categoryName}</span>
            {isSemanticMatch(product, query) && <span className="ml-1 text-sky-600 font-bold">&bull; Khớp ngữ nghĩa</span>}
          </span>
        </span>
      </span>
      <span className="text-right shrink-0">
        <span className="block font-black text-rose-600">{product.fromPrice && 'Từ '}{formatVND(product.price)}</span>
        {product.originalPrice && <span className="block text-[10px] text-slate-400 line-through">{formatVND(product.originalPrice)}</span>}
      </span>
    </Link>
  );
}
