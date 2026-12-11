'use client';

import { useEffect } from 'react';

/** Trang gặp lỗi lúc tải (thường là máy chủ gián đoạn). Dùng cho các file error.tsx. */
export function ErrorMessage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div role="alert" className="min-h-[60vh] flex flex-col items-center justify-center text-center gap-3 p-6">
      <h1 className="text-xl font-black">Chưa tải được trang này</h1>
      <p className="text-sm text-slate-600 max-w-md">Máy chủ đang gián đoạn. Bạn thử lại sau ít phút nhé.</p>
      <button type="button" onClick={() => retry()} className="mt-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-500 font-bold text-sm cursor-pointer">Thử lại</button>
    </div>
  );
}
