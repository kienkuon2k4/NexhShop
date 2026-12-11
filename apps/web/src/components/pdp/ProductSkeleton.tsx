import React from 'react';

/** Khung chờ của trang sản phẩm. */
export const ProductSkeleton = () => (
  <div role="status" aria-label="Đang tải sản phẩm" className="bg-white p-5 rounded-2xl border border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
    <div className="lg:col-span-5 h-80 md:h-[430px] bg-slate-100 rounded-2xl" />
    <div className="lg:col-span-4 space-y-4">
      <div className="h-6 bg-slate-100 rounded-lg" />
      <div className="h-6 w-2/3 bg-slate-100 rounded-lg" />
      <div className="h-20 bg-slate-100 rounded-2xl" />
      <div className="h-40 bg-slate-100 rounded-2xl" />
    </div>
    <div className="lg:col-span-3 h-72 bg-slate-100 rounded-2xl" />
  </div>
);
