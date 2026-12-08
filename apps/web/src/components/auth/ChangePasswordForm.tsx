'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, EyeOff, KeyRound, RefreshCw, X } from 'lucide-react';
import { PASSWORD_MIN_LENGTH } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';

type Notice = { type: 'success' | 'error'; text: string; needsReset?: boolean };

/** Đổi mật khẩu khi đang đăng nhập; thành công thì các thiết bị khác bị đăng xuất. */
export function ChangePasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return setNotice({ type: 'error', text: 'Vui lòng nhập mật khẩu hiện tại.' });
    if (next.length < PASSWORD_MIN_LENGTH) {
      return setNotice({ type: 'error', text: `Mật khẩu mới phải có ít nhất ${PASSWORD_MIN_LENGTH} ký tự.` });
    }
    if (next === current) return setNotice({ type: 'error', text: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
    if (next !== confirm) return setNotice({ type: 'error', text: 'Mật khẩu nhập lại không khớp.' });

    setBusy(true);
    setNotice(null);
    try {
      await coreApi('/me/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setNotice({ type: 'success', text: 'Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.' });
    } catch (failure) {
      setNotice({
        type: 'error',
        text: failure instanceof CoreApiError ? failure.message : 'Không đổi được mật khẩu. Vui lòng thử lại.',
        needsReset: failure instanceof CoreApiError && failure.code === 'PASSWORD_NOT_SET',
      });
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 transition';

  return (
    <form onSubmit={submit} className="space-y-4 pt-5 border-t border-slate-100" noValidate>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-amber-600" />
            Đổi Mật Khẩu
          </h3>
          <p className="text-slate-500 text-[11px] mt-0.5">Sau khi đổi, các phiên đăng nhập trên thiết bị khác sẽ bị đăng xuất.</p>
        </div>
        <button
          type="button"
          onClick={() => setShow(value => !value)}
          className="text-slate-400 hover:text-slate-700 cursor-pointer"
          aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border flex items-start gap-2.5 font-bold ${
            notice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {notice.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            : <X className="w-4 h-4 text-rose-600 shrink-0" />}
          <span>
            {notice.text}
            {notice.needsReset && (
              <> <Link href="/quen-mat-khau" className="underline text-amber-700">Tạo mật khẩu qua email</Link></>
            )}
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="block text-slate-700 font-bold mb-1">Mật khẩu hiện tại *</span>
          <input type={show ? 'text' : 'password'} autoComplete="current-password" className={inputClass}
            value={current} onChange={event => { setCurrent(event.target.value); setNotice(null); }} disabled={busy} />
        </label>
        <label className="block">
          <span className="block text-slate-700 font-bold mb-1">Mật khẩu mới *</span>
          <input type={show ? 'text' : 'password'} autoComplete="new-password" className={inputClass}
            placeholder={`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự`}
            value={next} onChange={event => { setNext(event.target.value); setNotice(null); }} disabled={busy} />
        </label>
        <label className="block">
          <span className="block text-slate-700 font-bold mb-1">Nhập lại mật khẩu mới *</span>
          <input type={show ? 'text' : 'password'} autoComplete="new-password" className={inputClass}
            value={confirm} onChange={event => { setConfirm(event.target.value); setNotice(null); }} disabled={busy} />
        </label>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Link href="/quen-mat-khau" className="text-[11px] text-amber-700 hover:underline font-semibold">Quên mật khẩu hiện tại?</Link>
        <button
          type="submit"
          disabled={busy || !current || !next || !confirm}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>{busy ? 'Đang đổi…' : 'Đổi mật khẩu'}</span>
        </button>
      </div>
    </form>
  );
}
