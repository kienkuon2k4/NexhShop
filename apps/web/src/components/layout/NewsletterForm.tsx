'use client';

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { NewsletterSubscribeResponse } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';
import { validateEmail } from '@/utils/validators';

type Notice = { type: 'success' | 'error'; text: string; devUrl?: string };

/** Form nhận tin ở chân trang: gửi email xác nhận (double opt-in) qua service notification. */
export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const check = validateEmail(email);
    if (!check.isValid) return setNotice({ type: 'error', text: check.message ?? 'Email không hợp lệ.' });
    setBusy(true);
    setNotice(null);
    try {
      const result = await coreApi<NewsletterSubscribeResponse>('/newsletter/subscribe', { method: 'POST', body: { email: email.trim() } });
      setNotice({ type: 'success', text: result.message, devUrl: result.devConfirmUrl });
      setEmail('');
    } catch (failure) {
      setNotice({ type: 'error', text: failure instanceof CoreApiError ? failure.message : 'Không đăng ký được. Vui lòng thử lại.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 pt-2" noValidate>
      <label htmlFor="newsletter-email" className="font-bold text-white text-xs block">Đăng ký nhận ưu đãi và mã giảm giá mới nhất:</label>
      <div className="flex items-center rounded-xl bg-slate-900 border border-slate-700 p-1 focus-within:border-amber-400">
        <input
          id="newsletter-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={event => { setEmail(event.target.value); setNotice(null); }}
          placeholder="Nhập email của bạn..."
          disabled={busy}
          className="bg-transparent px-3 py-1.5 text-xs text-white outline-none flex-1 placeholder:text-slate-500 min-w-0"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-4 py-1.5 rounded-lg text-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
        >
          {busy && <RefreshCw className="w-3 h-3 animate-spin" />}
          Đăng Ký
        </button>
      </div>
      {notice && (
        <div role={notice.type === 'error' ? 'alert' : 'status'} className={`text-[11px] flex items-start gap-1 ${notice.type === 'success' ? 'text-emerald-400' : 'text-rose-400'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-px" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />}
          <span>
            {notice.text}
            {notice.devUrl && (
              <> (Dev chưa cấu hình email: <a href={notice.devUrl} className="underline text-amber-300">mở link xác nhận</a>)</>
            )}
          </span>
        </div>
      )}
    </form>
  );
}
