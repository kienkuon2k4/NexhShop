'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Lock, RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react';
import { PASSWORD_MIN_LENGTH, PASSWORD_RESET_TOKEN_PATTERN } from '@nextshop/contracts';
import { CoreApiError, coreApi } from '@/lib/core-api';

// Token nằm sau dấu # nên không bao giờ gửi lên máy chủ trong request tải trang hay header Referer.
function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
const serverToken = () => null;

export function ResetPasswordForm() {
  const token = useSyncExternalStore(subscribe, readToken, serverToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalidLink, setInvalidLink] = useState(false);
  const [done, setDone] = useState(false);

  if (token === null) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />;

  if (invalidLink || !PASSWORD_RESET_TOKEN_PATTERN.test(token)) {
    return (
      <div className="space-y-4 text-center py-2">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <p className="text-sm text-slate-700 leading-relaxed" role="alert">
          {error || 'Liên kết đặt lại mật khẩu không hợp lệ. Vui lòng mở đúng liên kết trong email.'}
        </p>
        <Link
          href="/quen-mat-khau"
          className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 font-bold text-xs shadow-md"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Yêu cầu liên kết mới</span>
        </Link>
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(`Mật khẩu phải có ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`);
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await coreApi('/auth/password/reset', { method: 'POST', body: { token, password } });
      setDone(true);
      // Xóa token khỏi thanh địa chỉ / lịch sử, rồi vào trang chủ với phiên mới.
      setTimeout(() => window.location.replace('/'), 1200);
    } catch (failure) {
      if (failure instanceof CoreApiError && failure.code === 'INVALID_RESET_TOKEN') setInvalidLink(true);
      setError(failure instanceof CoreApiError ? failure.message : 'Không thể đặt lại mật khẩu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="p-4 bg-emerald-600 text-white font-bold text-sm rounded-2xl flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 shrink-0" />
        <span>Đã đổi mật khẩu và đăng xuất mọi thiết bị khác. Đang chuyển về trang chủ…</span>
      </div>
    );
  }

  const inputClass =
    'w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 focus:border-amber-400 focus:ring-4 focus:ring-amber-400/20 outline-none text-sm text-slate-900';

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div>
        <label htmlFor="reset-password" className="block text-xs font-bold text-slate-700 mb-1.5">Mật khẩu mới *</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="reset-password"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            className={inputClass}
            placeholder={`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự`}
            value={password}
            onChange={event => { setPassword(event.target.value); setError(''); }}
            disabled={busy}
            autoFocus
          />
          <button
            type="button"
            onClick={() => setShow(value => !value)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          >
            {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>
      <div>
        <label htmlFor="reset-confirm" className="block text-xs font-bold text-slate-700 mb-1.5">Nhập lại mật khẩu mới *</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="reset-confirm"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            className={inputClass}
            value={confirm}
            onChange={event => { setConfirm(event.target.value); setError(''); }}
            disabled={busy}
          />
        </div>
      </div>
      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{error}</div>
      )}
      <button
        type="submit"
        disabled={busy || !password || !confirm}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
        <span>{busy ? 'Đang cập nhật…' : 'Đặt lại mật khẩu'}</span>
      </button>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        Sau khi đổi, mọi phiên đăng nhập cũ trên các thiết bị khác sẽ bị đăng xuất.
      </p>
    </form>
  );
}
