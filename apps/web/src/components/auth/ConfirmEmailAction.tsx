'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { LINK_TOKEN_PATTERN } from '@nextshop/contracts';
import { useAuth } from '@/context/AuthContext';
import { coreApi } from '@/lib/core-api';
import { useHashToken } from '@/lib/use-location-hash';

type Result = { ok: boolean; text: string };

/** Xác nhận email mới. Người dùng bấm nút mới gửi, để trình quét link trong hộp thư không xác nhận thay. */
export function ConfirmEmailAction() {
  const token = useHashToken();
  const { currentUser, reloadUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  if (token === null) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />;

  const confirm = async () => {
    setBusy(true);
    try {
      const { email } = await coreApi<{ email: string }>('/auth/email/confirm', { method: 'POST', body: { token } });
      setResult({ ok: true, text: `Đã đổi email đăng nhập thành ${email}.` });
      // Tên và email đang hiện trên trang là của phiên đăng nhập: lấy lại cho khớp.
      if (currentUser) await reloadUser().catch(() => {});
    } catch (failure) {
      setResult({ ok: false, text: failure instanceof Error ? failure.message : 'Không xác nhận được. Vui lòng thử lại.' });
    } finally {
      setBusy(false);
    }
  };

  const valid = LINK_TOKEN_PATTERN.test(token);
  const shown: Result | null = valid ? result : { ok: false, text: 'Liên kết không hợp lệ. Vui lòng mở đúng liên kết trong email của NextShop.' };

  return (
    <div className="space-y-4 text-center py-2">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center"><MailCheck className="w-6 h-6" /></div>
      {shown ? (
        <p role={shown.ok ? 'status' : 'alert'} className={`p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2 text-left ${
          shown.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-800'
        }`}>
          {shown.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{shown.text}</span>
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-600 leading-relaxed">Bấm nút bên dưới để dùng email này đăng nhập NextShop từ bây giờ.</p>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
            {busy ? 'Đang xác nhận…' : 'Xác nhận email mới'}
          </button>
        </>
      )}
      <div className="pt-4 border-t border-slate-100 text-xs font-semibold text-slate-500">
        <Link href="/" className="hover:text-slate-800">← Về trang chủ</Link>
      </div>
    </div>
  );
}
