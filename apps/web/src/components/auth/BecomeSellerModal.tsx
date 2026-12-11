'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Store } from 'lucide-react';
import { SHOP_CATEGORY_LABELS } from '@nextshop/contracts';
import { routes } from '@/components/marketplace/routes';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import type { ShopRegistrationRequest, User } from '@/types';
import {
  validateAddressLine, validateOperatingHours, validatePhone, validateShopDescription, validateShopName, validateTaxOrCitizenId,
} from '@/utils/validators';

type TextField = 'shopName' | 'description' | 'phone' | 'taxOrId' | 'address' | 'openTime' | 'closeTime';

/** Hồ sơ mở gian hàng của `user`, gửi cho quản trị viên duyệt. */
export function BecomeSellerModal({ user, onClose, onSubmitted }: { user: User; onClose: () => void; onSubmitted: () => void }) {
  const { submitShopRegistration } = useAuth();
  const [form, setForm] = useState<Required<ShopRegistrationRequest>>({
    shopName: '', description: '', category: 'giadung', phone: user.phone ?? '', taxOrId: '', address: '', openTime: '08:00', closeTime: '22:00',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: TextField) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(current => ({ ...current, [key]: event.target.value })),
    className: inputClass,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const failed = [
      validateShopName(form.shopName),
      validateShopDescription(form.description),
      validatePhone(form.phone),
      validateTaxOrCitizenId(form.taxOrId),
      validateAddressLine(form.address),
      validateOperatingHours(form.openTime, form.closeTime),
    ].find(check => !check.isValid);
    setError(failed?.message ?? null);
    if (failed) return;
    setBusy(true);
    try {
      await submitShopRegistration(form);
      onSubmitted();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không gửi được hồ sơ. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <Modal title="Đăng ký mở gian hàng" icon={<Store className="w-4 h-4 text-amber-400" />} onClose={onClose} className="max-w-xl">
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-slate-600 leading-relaxed">
          Quản trị viên xem hồ sơ rồi cấp quyền bán hàng cho tài khoản <strong className="text-slate-900">{user.email}</strong>. Mở gian hàng
          miễn phí; xem <Link href={routes.help('ban-hang')} onClick={onClose} className="text-amber-700 font-semibold hover:underline">phí sàn và cách nhận tiền</Link>.
        </p>
        <Field label="Tên gian hàng" required>
          <input {...field('shopName')} maxLength={60} placeholder="Gia Dụng Bếp Xanh" />
        </Field>
        <Field label="Giới thiệu gian hàng" required hint={`${form.description.length}/500 ký tự`}>
          <textarea rows={3} {...field('description')} maxLength={500} placeholder="Bạn bán gì, nguồn hàng, bảo hành..." />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Ngành hàng chính" required>
            <select value={form.category} onChange={event => setForm(current => ({ ...current, category: event.target.value }))} className={inputClass}>
              {Object.entries(SHOP_CATEGORY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <Field label="Số điện thoại" required>
            <input type="tel" {...field('phone')} autoComplete="tel" placeholder="0988777666" />
          </Field>
        </div>
        <Field label="Mã số thuế hoặc số CCCD" required>
          <input {...field('taxOrId')} inputMode="numeric" placeholder="MST 10-13 số hoặc CCCD 12 số" />
        </Field>
        <Field label="Địa chỉ lấy hàng" required>
          <input {...field('address')} maxLength={150} placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giờ mở cửa" required><input type="time" {...field('openTime')} /></Field>
          <Field label="Giờ đóng cửa" required><input type="time" {...field('closeTime')} /></Field>
        </div>
        {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</p>}
        <div className="flex items-center justify-between gap-3">
          <p className="text-slate-500 text-[11px]">
            Gửi hồ sơ là đồng ý với <Link href={routes.help('quy-che')} onClick={onClose} className="underline">quy chế hoạt động</Link>.
          </p>
          <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-60 disabled:cursor-wait shrink-0">
            {busy ? 'Đang gửi...' : 'Gửi hồ sơ'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
