'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, ArrowRight, RefreshCw, CheckCircle2 } from 'lucide-react';
import { CoreApiError, coreApi } from '@/lib/core-api';
import { validateEmail } from '@/utils/validators';

type ForgotResult = { status: string; message: string; devResetUrl?: string };

/** Gửi yêu cầu nhận liên kết đặt lại mật khẩu; phản hồi giống nhau dù email có đăng ký hay không. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ForgotResult | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const check = validateEmail(email);
    if (!check.isValid) {
      setError(check.message ?? 'Email không hợp lệ.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setResult(await coreApi<ForgotResult>('/auth/password/forgot', { method: 'POST', body: { email: email.trim() } }));
    } catch (failure) {
      setError(failure instanceof CoreApiError ? failure.message : 'Không thể gửi yêu cầu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-4 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <p className="text-sm text-slate-700 leading-relaxed" role="status">{result.message}</p>
        {result.devResetUrl && (
          <div className="p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 text-left text-xs text-amber-950 space-y-2">
            <p className="font-bold">Môi trường dev chưa cấu hình gửi email, dùng liên kết sau:</p>
            <a href={result.devResetUrl} className="block break-all font-mono text-amber-800 underline">
              {result.devResetUrl}
            </a>
          </div>
        )}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setResult(null)}
            className="text-amber-700 hover:text-amber-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Gửi lại / dùng email khác</span>
          </button>
          <Link href="/" className="text-slate-500 hover:text-slate-800">← Về trang chủ</Link>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <p className="text-xs text-slate-600 leading-relaxed">
        Nhập email đã đăng ký. Chúng tôi sẽ gửi liên kết đặt lại mật khẩu, có hiệu lực trong 30 phút.
      </p>
      <div>
        <label htmlFor="forgot-email" className="block text-xs font-bold text-slate-700 mb-1.5">Email *</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 outline-none text-sm text-slate-900"
            placeholder="email@vidu.com"
            value={email}
            onChange={event => { setEmail(event.target.value); setError(''); }}
            disabled={busy}
            autoFocus
          />
        </div>
      </div>
      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{error}</div>
      )}
      <button
        type="submit"
        disabled={busy || !email.trim()}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
        <span>{busy ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}</span>
      </button>
      <div className="pt-4 border-t border-slate-100 text-xs font-semibold text-slate-500">
        <Link href="/" className="hover:text-slate-800">← Quay lại đăng nhập</Link>
      </div>
    </form>
  );
}
