'use client';

import React, { useId, useState } from 'react';
import { Building2, Home, MapPin } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useWards } from '@/lib/use-wards';
import type { ShippingAddress } from '@/types';
import { findArea } from '@/utils/areas';
import { validateAddressLine, validateAdministrativeArea, validateFullName, validatePhone } from '@/utils/validators';
import { PROVINCES } from './provinces';

type Fields = Omit<ShippingAddress, 'id'>;

const LABELS: { value: ShippingAddress['label']; text: string; icon: typeof Home }[] = [
  { value: 'NHÀ RIÊNG', text: 'Nhà riêng', icon: Home },
  { value: 'CƠ QUAN', text: 'Cơ quan', icon: Building2 },
  { value: 'KHÁC', text: 'Khác', icon: MapPin },
];

const inputClass = 'w-full px-3 py-2 bg-white border border-slate-300 rounded-xl outline-none focus:border-amber-400 font-medium';

/** Lỗi đầu tiên của địa chỉ, hoặc null nếu hợp lệ. */
function problemOf(fields: Fields): string | null {
  const checks = [
    validateFullName(fields.receiverName),
    validatePhone(fields.phone),
    validateAdministrativeArea(fields.city, 'Tỉnh/Thành phố'),
    validateAdministrativeArea(fields.ward, 'Phường/Xã'),
    validateAddressLine(fields.addressLine),
  ];
  return checks.find(check => !check.isValid)?.message ?? null;
}

/** Thêm địa chỉ vào sổ, hoặc sửa địa chỉ `address`. `onSaved` nhận địa chỉ vừa lưu. */
export function AddressForm({ address, onSaved, onCancel }: {
  address?: ShippingAddress;
  onSaved: (address: ShippingAddress) => void;
  onCancel: () => void;
}) {
  const { currentUser, addresses, addShippingAddress, updateShippingAddress } = useAuth();
  const listId = useId();
  // Địa chỉ đầu tiên luôn là mặc định; địa chỉ mặc định chỉ đổi được bằng cách chọn địa chỉ khác làm mặc định.
  const mustBeDefault = address ? address.isDefault : addresses.length === 0;
  const [fields, setFields] = useState<Fields>(address ?? {
    receiverName: currentUser?.name ?? '', phone: currentUser?.phone ?? '', city: '', district: '', ward: '', addressLine: '',
    label: 'NHÀ RIÊNG', isDefault: mustBeDefault,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields(current => ({ ...current, [key]: value }));

  const province = findArea(PROVINCES, fields.city);
  const wards = useWards(province);
  // Địa chỉ lưu từ trước (có thể theo tên cũ, còn quận/huyện) mà không đổi khu vực thì giữ nguyên.
  const sameArea = !!address && fields.city === address.city && fields.ward === address.ward;
  const outdated = sameArea && !!address.district;
  // Đổi sang tỉnh khác thì phường/xã đã nhập không còn đúng.
  const changeCity = (city: string) => setFields(current => {
    const next = findArea(PROVINCES, city);
    return { ...current, city, ward: next && next !== findArea(PROVINCES, current.city) ? '' : current.ward };
  });
  const areaProblem = () => {
    if (sameArea) return null;
    if (!province) return 'Hãy chọn Tỉnh/Thành phố có trong danh sách.';
    if (wards && !findArea(wards, fields.ward)) return `Hãy chọn Phường/Xã có trong danh sách của ${province}.`;
    return null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = problemOf(fields) ?? areaProblem();
    setError(problem);
    if (problem || saving) return;
    const input: Fields = {
      ...fields,
      receiverName: fields.receiverName.trim(),
      phone: fields.phone.trim(),
      // Lưu đúng tên trong danh mục, kể cả khi gõ tắt hoặc không dấu.
      city: sameArea ? fields.city : province ?? fields.city.trim(),
      district: sameArea ? fields.district : '',
      ward: sameArea ? fields.ward : findArea(wards ?? [], fields.ward) ?? fields.ward.trim(),
      addressLine: fields.addressLine.trim(),
    };
    setSaving(true);
    try {
      if (address) await updateShippingAddress({ ...input, id: address.id });
      onSaved(address ? { ...input, id: address.id } : await addShippingAddress(input));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được địa chỉ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const textField = (key: 'receiverName' | 'phone' | 'addressLine', label: string, placeholder: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="block font-bold text-slate-700 mb-1">{label} <span className="text-rose-500">*</span></span>
      <input required value={fields[key]} onChange={event => set(key, event.target.value)} placeholder={placeholder} className={inputClass} {...props} />
    </label>
  );
  /** Ô vừa chọn từ danh sách vừa gõ để tìm. */
  const areaField = (key: 'city' | 'ward', label: string, placeholder: string, options: readonly string[], onChange: (value: string) => void) => (
    <label className="block">
      <span className="block font-bold text-slate-700 mb-1">{label} <span className="text-rose-500">*</span></span>
      <input required list={`${listId}-${key}`} value={fields[key]} onChange={event => onChange(event.target.value)} placeholder={placeholder} autoComplete="off" className={inputClass} />
      <datalist id={`${listId}-${key}`}>{options.map(name => <option key={name} value={name} />)}</datalist>
    </label>
  );

  return (
    <form onSubmit={submit} className="space-y-3.5 text-xs" noValidate>
      {error && <p role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-bold">{error}</p>}

      <fieldset>
        <legend className="font-bold text-slate-700 mb-1.5">Loại địa chỉ</legend>
        <div className="grid grid-cols-3 gap-2">
          {LABELS.map(({ value, text, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => set('label', value)}
              aria-pressed={fields.label === value}
              className={`py-2 px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                fields.label === value ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-400/20' : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{text}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {textField('receiverName', 'Họ và tên người nhận', 'Ví dụ: Nguyễn Văn An', { autoComplete: 'name' })}
        {textField('phone', 'Số điện thoại nhận hàng', 'Ví dụ: 0912 345 678', { type: 'tel', autoComplete: 'tel' })}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {areaField('city', 'Tỉnh / Thành phố', 'Chọn hoặc gõ để tìm', PROVINCES, changeCity)}
        {areaField('ward', 'Phường / Xã', province ? 'Chọn hoặc gõ để tìm' : 'Chọn tỉnh/thành phố trước', wards ?? [], value => set('ward', value))}
      </div>
      {outdated && (
        <p className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900">
          Địa chỉ này còn ghi {address.district}. Từ 01/07/2025 không còn cấp quận/huyện, hãy chọn lại phường/xã hiện hành để giao hàng đúng nơi.
        </p>
      )}
      {textField('addressLine', 'Số nhà, ngõ, tên đường', 'Ví dụ: Số 18, ngõ 86 đường Cầu Giấy', { autoComplete: 'street-address' })}

      <label className={`flex items-center gap-2 select-none ${mustBeDefault ? '' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          checked={fields.isDefault || mustBeDefault}
          disabled={mustBeDefault}
          onChange={event => set('isDefault', event.target.checked)}
          className="w-4 h-4 accent-amber-500"
        />
        <span className="font-semibold text-slate-800">Đặt làm địa chỉ nhận hàng mặc định</span>
      </label>

      <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
        <button type="button" onClick={onCancel} className="px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer">
          Hủy bỏ
        </button>
        <button type="submit" disabled={saving} className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl cursor-pointer shadow-xs disabled:opacity-60">
          {saving ? 'Đang lưu...' : 'Lưu địa chỉ'}
        </button>
      </div>
    </form>
  );
}
