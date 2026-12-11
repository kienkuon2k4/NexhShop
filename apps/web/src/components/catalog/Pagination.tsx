import React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';

const stepClass = 'px-3 py-1.5 rounded-xl border border-slate-200 font-bold flex items-center gap-1 text-slate-700 shadow-2xs';

/** Trang đầu, trang cuối và các trang quanh trang hiện tại; null là dấu "…". */
export function pageNumbers(current: number, last: number): Array<number | null> {
  const wanted = [1, current - 1, current, current + 1, last].filter(page => page >= 1 && page <= last);
  const pages = [...new Set(wanted)].sort((a, b) => a - b);
  return pages.flatMap((page, index) => (index > 0 && page - pages[index - 1] > 1 ? [null, page] : [page]));
}

/** Thanh chuyển trang bằng link (mở được ở tab mới, công cụ tìm kiếm đọc được). */
export function Pagination({ page, pageSize, total, hrefOf }: {
  page: number;
  pageSize: number;
  total: number;
  hrefOf: (page: number) => string;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const step = (target: number, label: string, content: React.ReactNode) => (target >= 1 && target <= last
    ? <Link href={hrefOf(target)} aria-label={label} className={`${stepClass} hover:bg-slate-100 transition`}>{content}</Link>
    : <span aria-hidden className={`${stepClass} opacity-30`}>{content}</span>);

  return (
    <nav aria-label="Phân trang" className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
      <div className="text-slate-500 text-[11px] flex items-center gap-1.5">
        <Layers className="w-3.5 h-3.5 text-slate-400" />
        <span>
          Đang xem sản phẩm <strong className="text-slate-800">{from}</strong> – <strong className="text-slate-800">{Math.min(page * pageSize, total)}</strong> trong {total}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {step(page - 1, 'Trang trước', <><ChevronLeft className="w-3.5 h-3.5" /><span className="hidden sm:inline">Trang trước</span></>)}
        {pageNumbers(page, last).map((number, index) => (number === null
          ? <span key={`gap-${index}`} className="px-1 text-slate-400">…</span>
          : (
            <Link
              key={number}
              href={hrefOf(number)}
              aria-label={`Trang ${number}`}
              aria-current={number === page ? 'page' : undefined}
              className={`w-8 h-8 rounded-xl font-black flex items-center justify-center shadow-2xs transition ${
                number === page ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {number}
            </Link>
          )))}
        {step(page + 1, 'Trang sau', <><span className="hidden sm:inline">Trang sau</span><ChevronRight className="w-3.5 h-3.5" /></>)}
      </div>
    </nav>
  );
}
