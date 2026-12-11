import React from 'react';

const box = 'bg-white rounded-2xl border border-slate-200 animate-pulse';

/** Khung chờ của các ô nổi bật. */
export const CardsSkeleton = () => (
  <div aria-hidden className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
    {Array.from({ length: 4 }, (_, index) => <div key={index} className={`${box} h-72`} />)}
  </div>
);

/** Khung chờ của lưới sản phẩm. */
export const ListingSkeleton = () => (
  <div role="status" aria-label="Đang tải sản phẩm" className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 space-y-5">
    <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
      {Array.from({ length: 10 }, (_, index) => <div key={index} className="h-72 bg-slate-100 rounded-2xl animate-pulse" />)}
    </div>
  </div>
);
