'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle2, X } from 'lucide-react';
import { routes } from '@/components/marketplace/routes';

export type CartToastState = { key: number; title: string; lines: number };

/** Báo "đã thêm vào giỏ" không chặn thao tác (thay cho alert); tự ẩn sau vài giây. */
export function CartToast({ toast, onDismiss }: { toast: CartToastState | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, 3500);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;
  const text = toast.lines > 1
    ? `Đã thêm ${toast.lines} sản phẩm vào giỏ hàng`
    : `Đã thêm "${toast.title.length > 40 ? `${toast.title.slice(0, 40)}…` : toast.title}" vào giỏ hàng`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md bg-slate-900 text-white rounded-2xl shadow-2xl p-3.5 flex items-center gap-3 text-xs animate-in fade-in slide-in-from-bottom-2"
    >
      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
      <span className="flex-1 font-semibold">{text}</span>
      <Link href={routes.cart} onClick={onDismiss} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold shrink-0">
        Xem giỏ hàng
      </Link>
      <button type="button" onClick={onDismiss} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Đóng">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
