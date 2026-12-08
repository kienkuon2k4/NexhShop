import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';

/** Khung chung cho các trang tài khoản độc lập (quên / đặt lại mật khẩu). */
export function AuthPageShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-[#273142] to-[#19202c] text-white p-6">
          <div className="flex items-center justify-between mb-4">
            <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white transition">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về trang chủ</span>
            </Link>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>256-bit SSL</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shadow-md shrink-0">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">{title}</h1>
              <p className="text-slate-300 text-xs mt-0.5">{subtitle}</p>
            </div>
          </div>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </main>
  );
}
