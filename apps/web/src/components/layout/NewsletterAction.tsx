'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, MailCheck, MailX, RefreshCw } from 'lucide-react';
import type { NewsletterStatusResponse } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';
import { parseNewsletterHash } from '@/utils/newsletter-link';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
const readHash = () => window.location.hash;
const serverHash = () => null;

const copy = {
  confirm: {
    icon: MailCheck,
    title: 'Xác nhận đăng ký nhận tin',
    body: 'Bấm nút bên dưới để bắt đầu nhận ưu đãi và mã giảm giá từ NextShop qua email.',
    button: 'Xác nhận đăng ký',
    path: '/newsletter/confirm',
    done: (email: string) => `Đã xác nhận! ${email} sẽ nhận ưu đãi mới nhất từ NextShop. Mỗi email đều có link hủy đăng ký.`,
  },
  unsubscribe: {
    icon: MailX,
    title: 'Hủy đăng ký nhận tin',
    body: 'Bạn sẽ không nhận email ưu đãi từ NextShop nữa. Email về đơn hàng của tài khoản vẫn gửi bình thường.',
    button: 'Hủy đăng ký',
    path: '/newsletter/unsubscribe',
    done: (email: string) => `Đã hủy đăng ký. ${email} sẽ không nhận bản tin NextShop nữa. Bạn có thể đăng ký lại ở cuối trang bất kỳ lúc nào.`,
  },
};

/** Người dùng bấm nút mới gửi (không tự gửi khi mở trang), để trình quét link trong hộp thư không xác nhận/hủy thay. */
export function NewsletterAction() {
  const hash = useSyncExternalStore(subscribe, readHash, serverHash);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  if (hash === null) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />;
  const action = parseNewsletterHash(hash);

  if (action.kind === 'invalid') {
    return (
      <div className="space-y-4 text-center py-2">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <p className="text-sm text-slate-700" role="alert">Liên kết không hợp lệ. Vui lòng mở đúng liên kết trong email của NextShop.</p>
        <Link href="/" className="inline-block text-xs font-bold text-amber-700 hover:underline">← Về trang chủ để đăng ký lại</Link>
      </div>
    );
  }

  const text = copy[action.kind];
  const Icon = text.icon;

  async function run() {
    if (action.kind === 'invalid') return;
    setBusy(true);
    try {
      const response = await coreApi<NewsletterStatusResponse>(text.path, { method: 'POST', body: { token: action.token } });
      setResult({ ok: true, text: text.done(response.email) });
    } catch (failure) {
      setResult({ ok: false, text: failure instanceof CoreApiError ? failure.message : 'Không thực hiện được. Vui lòng thử lại.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 text-center py-2">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <h2 className="font-black text-slate-900 text-base">{text.title}</h2>
      {result ? (
        <div role={result.ok ? 'status' : 'alert'} className={`p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2 text-left ${
          result.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-800'
        }`}>
          {result.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{result.text}</span>
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-600 leading-relaxed">{text.body}</p>
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
            <span>{busy ? 'Đang xử lý…' : text.button}</span>
          </button>
        </>
      )}
      <div className="pt-4 border-t border-slate-100 text-xs font-semibold text-slate-500">
        <Link href="/" className="hover:text-slate-800">← Về trang chủ</Link>
      </div>
    </div>
  );
}
