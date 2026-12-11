'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { PASSWORD_MIN_LENGTH } from '@nextshop/contracts';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { notify } from '@/lib/notify';
import type { User } from '@/types';
import { validateEmail, validateFullName } from '@/utils/validators';
import { GoogleLogo } from './GoogleLogo';

/** Đăng nhập hoặc đăng ký. `message`: vì sao cần đăng nhập. */
export function LoginModal({ message, onClose, onLoggedIn }: {
  message?: string;
  onClose: () => void;
  onLoggedIn: (user: User) => void;
}) {
  const { login, register } = useAuth();
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const problem = () => {
    const emailCheck = validateEmail(email);
    if (!emailCheck.isValid) return emailCheck.message ?? 'Vui lòng nhập email hợp lệ.';
    if (!password) return 'Vui lòng nhập mật khẩu.';
    if (!isRegister) return null;
    const nameCheck = validateFullName(name);
    if (!nameCheck.isValid) return nameCheck.message ?? 'Vui lòng nhập họ và tên.';
    return password.length < PASSWORD_MIN_LENGTH ? `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự.` : null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const reason = problem();
    setError(reason);
    if (reason) return;
    setBusy(true);
    try {
      const address = email.trim().toLowerCase();
      const user = isRegister ? await register(address, password, name.trim()) : await login(address, password, remember);
      notify.success(isRegister ? `Đã tạo tài khoản. Chào mừng ${user.name}!` : `Chào ${user.name}!`);
      onLoggedIn(user);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đăng nhập được. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <Modal title={isRegister ? 'Đăng ký tài khoản' : 'Đăng nhập'} icon={<LogIn className="w-4 h-4 text-amber-400" />} onClose={onClose} className="max-w-md">
      <form onSubmit={submit} noValidate className="space-y-4">
        {message && <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">{message}</p>}

        {isRegister && (
          <Field label="Họ và tên" required>
            <input value={name} onChange={event => setName(event.target.value)} autoComplete="name" maxLength={60} placeholder="Nguyễn Văn An" className={inputClass} />
          </Field>
        )}
        <Field label="Email" required>
          <input type="email" value={email} onChange={event => { setEmail(event.target.value); setError(null); }} autoComplete="email" autoFocus className={inputClass} />
        </Field>
        <div>
          <Field label="Mật khẩu" required hint={isRegister ? `Ít nhất ${PASSWORD_MIN_LENGTH} ký tự.` : undefined}>
            <span className="relative block">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={event => { setPassword(event.target.value); setError(null); }}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                maxLength={200}
                className={`${inputClass} pr-10`}
              />
              <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer">
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </span>
          </Field>
        </div>

        {!isRegister && (
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
              <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} className="w-4 h-4 accent-amber-500" />
              Ghi nhớ đăng nhập
            </label>
            <Link href="/quen-mat-khau" onClick={onClose} className="text-amber-700 font-semibold hover:underline">Quên mật khẩu?</Link>
          </div>
        )}

        {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</p>}

        <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-60 disabled:cursor-wait">
          {busy ? 'Đang xử lý...' : isRegister ? 'Tạo tài khoản' : 'Đăng nhập'}
        </button>

        <div className="flex items-center gap-3 text-slate-400 text-[11px]">
          <span className="h-px flex-1 bg-slate-200" /> hoặc <span className="h-px flex-1 bg-slate-200" />
        </div>
        {/* Đường dẫn của API (chuyển hướng sang Google), không phải trang của Next. */}
        <a href="/api/v1/auth/google/start" className="w-full py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold text-slate-700 flex items-center justify-center gap-2.5">
          <GoogleLogo className="w-4 h-4" /> Tiếp tục với Google
        </a>

        <p className="text-center text-slate-500">
          {isRegister ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
          <button type="button" onClick={() => { setIsRegister(value => !value); setError(null); }} className="font-bold text-amber-700 hover:underline cursor-pointer">
            {isRegister ? 'Đăng nhập' : 'Đăng ký'}
          </button>
        </p>
      </form>
    </Modal>
  );
}
