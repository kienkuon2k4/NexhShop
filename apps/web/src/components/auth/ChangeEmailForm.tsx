'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, RefreshCw } from 'lucide-react';
import { CoreApiError, coreApi } from '@/lib/core-api';
import { validateEmail } from '@/utils/validators';

const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20';

type Sent = { message: string; devConfirmUrl?: string };

/** Đổi email đăng nhập: nhập mật khẩu, rồi bấm link xác nhận gửi tới email mới. */
export function ChangeEmailForm({ email }: { email: string }) {
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; needsPassword?: boolean } | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const check = validateEmail(newEmail);
    if (!check.isValid) return setError({ text: check.message ?? 'Email không hợp lệ.' });
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      setSent(await coreApi<Sent>('/me/email', { method: 'POST', body: { newEmail: newEmail.trim(), currentPassword: password } }));
      setNewEmail('');
      setPassword('');
    } catch (failure) {
      setError({
        text: failure instanceof Error ? failure.message : 'Không gửi được yêu cầu. Vui lòng thử lại.',
        needsPassword: failure instanceof CoreApiError && failure.code === 'PASSWORD_NOT_SET',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 pt-5 border-t border-slate-100" noValidate>
      <div>
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5"><Mail className="w-4 h-4 text-amber-600" /> Email đăng nhập</h3>
        <p className="text-slate-500 mt-0.5">Đang dùng <strong className="text-slate-800 break-all">{email}</strong>. Email chỉ đổi sau khi bạn bấm link gửi tới địa chỉ mới.</p>
      </div>
      {error && (
        <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
          {error.text}{' '}
          {error.needsPassword && <Link href="/quen-mat-khau" className="underline text-amber-700">Tạo mật khẩu qua email</Link>}
        </p>
      )}
      {sent && (
        <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold space-y-1.5">
          <p>{sent.message}</p>
          {sent.devConfirmUrl && (
            <p className="text-amber-900">
              Máy dev chưa cấu hình gửi email. <a href={sent.devConfirmUrl} className="underline">Mở link xác nhận</a>
            </p>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="block text-slate-700 font-bold mb-1">Email mới</span>
          <input type="email" value={newEmail} autoComplete="email" disabled={busy} className={inputClass}
            onChange={event => { setNewEmail(event.target.value); setError(null); }} />
        </label>
        <label className="block">
          <span className="block text-slate-700 font-bold mb-1">Mật khẩu hiện tại</span>
          <input type="password" value={password} autoComplete="current-password" disabled={busy} className={inputClass}
            onChange={event => { setPassword(event.target.value); setError(null); }} />
        </label>
      </div>
      <button type="submit" disabled={busy || !newEmail || !password} className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
        {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
        {busy ? 'Đang gửi...' : 'Gửi link xác nhận'}
      </button>
    </form>
  );
}
