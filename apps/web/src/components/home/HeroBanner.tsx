import React from 'react';
import Link from 'next/link';
import { ArrowRight, Footprints, ShieldCheck, Utensils } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';

const SHORTCUTS = [
  { category: 'giadung', label: 'Gia Dụng Bếp', icon: <Utensils className="w-5 sm:w-6 h-5 sm:h-6 text-amber-400" />, box: 'bg-amber-400/20' },
  { category: 'thoitrang', label: 'Sneaker & Style', icon: <Footprints className="w-5 sm:w-6 h-5 sm:h-6 text-rose-400" />, box: 'bg-rose-400/20' },
];

export function HeroBanner() {
  return (
    <section className="relative rounded-2xl overflow-hidden shadow-sm bg-gradient-to-r from-slate-800 via-slate-700 to-slate-900 text-white p-4 sm:p-6 md:p-10 flex flex-col md:flex-row items-center justify-between border border-slate-700/50">
      <div className="max-w-xl space-y-3 w-full">
        <span className="bg-amber-400 text-slate-950 font-black px-2.5 py-0.5 text-xs rounded uppercase tracking-wider inline-block">
          Đại Siêu Thị Mua Sắm NextShop
        </span>
        <h1 className="text-xl sm:text-2xl md:text-4xl font-extrabold tracking-tight leading-tight">
          Vạn Món Đủ Đầy Cho Mọi Nhu Cầu.
        </h1>
        <p className="text-slate-300 text-xs md:text-sm leading-relaxed">
          Thiết bị gia dụng, thời trang, điện tử và phụ kiện từ nhiều gian hàng. Đặt một lần, giao hỏa tốc hoặc tiêu chuẩn.
        </p>
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <Link
            href={routes.home({ category: 'flash' })}
            className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-5 sm:px-6 py-2.5 rounded-xl text-xs shadow transition active:scale-95 flex items-center gap-1.5"
          >
            <span>Xem Tất Cả Deal Hot</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href={routes.help('doi-tra')} className="text-xs text-amber-300 hover:underline flex items-center gap-1">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Trả hàng, hoàn tiền ngay trên đơn</span>
          </Link>
        </div>
      </div>

      <div className="mt-5 md:mt-0 flex gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto justify-center md:justify-end">
        {SHORTCUTS.map(({ category, label, icon, box }) => (
          <Link
            key={category}
            href={routes.home({ category })}
            className="flex-1 sm:flex-none w-auto sm:w-32 md:w-36 h-28 sm:h-32 md:h-36 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 p-3 flex flex-col items-center justify-center text-center hover:bg-white/15 transition group"
          >
            <span className={`w-10 sm:w-12 h-10 sm:h-12 rounded-xl flex items-center justify-center mb-1 group-hover:scale-110 transition ${box}`}>{icon}</span>
            <span className="text-xs font-bold">{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
