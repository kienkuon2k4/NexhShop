'use client';

import React, { useState } from 'react';
import { ChangeEmailForm } from '@/components/auth/ChangeEmailForm';
import { ChangePasswordForm } from '@/components/auth/ChangePasswordForm';
import { useAuth } from '@/context/AuthContext';
import { notify } from '@/lib/notify';
import type { User } from '@/types';
import { validateFullName, validatePhone } from '@/utils/validators';
import { RefundAccountForm } from './RefundAccountForm';

const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20';

export function ProfileTab({ user }: { user: User }) {
  const { updateUserProfile } = useAuth();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = name.trim() !== user.name || phone.trim() !== (user.phone ?? '');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // Số điện thoại không bắt buộc, nhưng đã nhập thì phải đúng.
    const checks = [validateFullName(name), ...(phone.trim() ? [validatePhone(phone)] : [])];
    const problem = checks.find(check => !check.isValid)?.message ?? null;
    setError(problem);
    if (problem || saving) return;
    setSaving(true);
    try {
      await updateUserProfile({ name: name.trim(), phone: phone.trim() });
      notify.success('Đã lưu hồ sơ.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được hồ sơ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm max-w-2xl space-y-6">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <h2 className="text-base font-black text-slate-900">Hồ sơ</h2>
          <p className="text-slate-500 mt-0.5">Tên và số điện thoại được điền sẵn khi bạn thêm địa chỉ nhận hàng.</p>
        </div>
        {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="block text-slate-700 font-bold mb-1">Họ và tên *</span>
            <input value={name} onChange={event => setName(event.target.value)} autoComplete="name" className={inputClass} />
          </label>
          <label className="block">
            <span className="block text-slate-700 font-bold mb-1">Số điện thoại</span>
            <input type="tel" value={phone} onChange={event => setPhone(event.target.value)} autoComplete="tel" placeholder="Chưa có" className={inputClass} />
          </label>
        </div>
        <button type="submit" disabled={!changed || saving} className="px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
        </button>
      </form>
      <RefundAccountForm />
      <ChangeEmailForm email={user.email} />
      <ChangePasswordForm />
    </div>
  );
}
