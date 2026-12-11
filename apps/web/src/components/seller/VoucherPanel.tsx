'use client';

import React, { useState } from 'react';
import { Plus, Tag } from 'lucide-react';
import { DEFAULT_VOUCHER_DAYS, SHIPPING_FEE_PER_SHOP, type ShopVoucherInput, type VoucherDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { coreApi, formatDate } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import { formatVND } from '@/utils/format';
import { endOfDay, voucherBenefit } from '@/utils/voucher';
import { PanelHeader } from './marketing-parts';

type DiscountType = VoucherDto['discountType'];

const NO_VOUCHERS: VoucherDto[] = [];
const STATUS: Record<VoucherDto['status'], { label: string; className: string }> = {
  ACTIVE: { label: 'Đang mở', className: 'bg-emerald-100 text-emerald-800' },
  PAUSED: { label: 'Tạm dừng', className: 'bg-slate-100 text-slate-600' },
  EXPIRED: { label: 'Hết hạn', className: 'bg-slate-100 text-slate-600' },
};
const TYPES: Record<DiscountType, { label: string; value: string; hint?: string }> = {
  FIXED: { label: 'Giảm một số tiền', value: 'Số tiền giảm (₫)' },
  PERCENT: { label: 'Giảm theo phần trăm', value: 'Mức giảm (%)', hint: 'Tối đa 90%.' },
  FREESHIP: { label: 'Giảm phí vận chuyển', value: 'Giảm phí tối đa (₫)', hint: `Phí vận chuyển mỗi đơn là ${formatVND(SHIPPING_FEE_PER_SHOP)}.` },
};

/** Mã giảm giá do shop phát hành, chỉ dùng cho sản phẩm của shop. */
export function VoucherPanel() {
  const { data: vouchers, ready, refresh } = useCoreResource('/seller/vouchers', (data: { vouchers: VoucherDto[] }) => data.vouchers, NO_VOUCHERS);
  const [creating, setCreating] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const toggle = async (voucher: VoucherDto) => {
    const status = voucher.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setBusyCode(voucher.code);
    try {
      await coreApi(`/seller/vouchers/${encodeURIComponent(voucher.code)}/status`, { method: 'POST', body: { status } });
      await refresh().catch(() => {});
      notify.success(status === 'ACTIVE' ? `Đã mở lại mã ${voucher.code}.` : `Đã tạm dừng mã ${voucher.code}.`);
    } catch (error) {
      notify.error(error, 'Không đổi được trạng thái của mã.');
    } finally {
      setBusyCode(null);
    }
  };

  if (!ready) return <ContentLoading />;
  return (
    <div className="space-y-4">
      <PanelHeader
        title="Mã giảm giá của shop"
        text="Người mua chọn hoặc nhập mã ở giỏ hàng. Mã chỉ giảm cho sản phẩm của shop và shop chịu phần tiền giảm."
        action={(
          <button type="button" onClick={() => setCreating(true)} className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Tạo mã
          </button>
        )}
      />
      {vouchers.length === 0 ? (
        <p className="p-8 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">Shop chưa có mã giảm giá nào.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
          {vouchers.map(voucher => (
            <li key={voucher.code} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <strong className="font-mono text-sm text-slate-900">{voucher.code}</strong>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${STATUS[voucher.status].className}`}>{STATUS[voucher.status].label}</span>
                </p>
                <p className="text-slate-700 mt-0.5">{voucher.title}</p>
                <p className="text-slate-500">
                  {voucherBenefit(voucher)} · đơn từ {formatVND(voucher.minOrderValue)} · hạn {formatDate(voucher.endsAt)}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-slate-600">Đã dùng <strong className="text-slate-900">{voucher.usedCount}/{voucher.usageLimit}</strong> lượt</span>
                {voucher.status !== 'EXPIRED' && (
                  <button type="button" onClick={() => void toggle(voucher)} disabled={busyCode === voucher.code} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer disabled:opacity-60">
                    {voucher.status === 'ACTIVE' ? 'Tạm dừng' : 'Mở lại'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <Modal title="Tạo mã giảm giá" icon={<Tag className="w-4 h-4 text-amber-400" />} onClose={() => setCreating(false)} className="max-w-lg">
          <VoucherForm
            onCreated={voucher => {
              setCreating(false);
              void refresh().catch(() => {});
              notify.success(`Đã tạo mã ${voucher.code}, dùng được đến hết ngày ${formatDate(voucher.endsAt)}.`);
            }}
            onClose={() => setCreating(false)}
          />
        </Modal>
      )}
    </div>
  );
}

const EMPTY_FORM = { code: '', title: '', discountType: 'FIXED' as DiscountType, value: '', cap: '', minOrder: '', limit: '100', endDay: '' };

function VoucherForm({ onCreated, onClose }: { onCreated: (voucher: VoucherDto) => void; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const type = TYPES[form.discountType];
  const field = (key: Exclude<keyof typeof EMPTY_FORM, 'discountType'>) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const value = key === 'code' ? event.target.value.toUpperCase() : event.target.value;
      setForm(current => ({ ...current, [key]: value }));
    },
    className: inputClass,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const input: ShopVoucherInput = {
      code: form.code,
      title: form.title,
      discountType: form.discountType,
      discountValue: Number(form.value),
      minOrderValue: Number(form.minOrder),
      usageLimit: Number(form.limit),
      ...(form.discountType === 'PERCENT' && form.cap && { maxDiscountAmount: Number(form.cap) }),
      ...(form.endDay && { endsAt: endOfDay(form.endDay) }),
    };
    try {
      const { voucher } = await coreApi<{ voucher: VoucherDto }>('/seller/vouchers', { method: 'POST', body: input });
      onCreated(voucher);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không tạo được mã giảm giá.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Mã" required hint="4-20 chữ cái hoặc chữ số, không dấu.">
          <input {...field('code')} maxLength={20} placeholder="SHOPGIAM20K" />
        </Field>
        <Field label="Loại giảm giá" required>
          <select value={form.discountType} onChange={event => setForm(current => ({ ...current, discountType: event.target.value as DiscountType }))} className={inputClass}>
            {Object.entries(TYPES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Tên chương trình" required hint="Người mua thấy tên này ở giỏ hàng.">
        <input {...field('title')} maxLength={100} placeholder="Giảm 20K cho đơn từ 200K" />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={type.value} required hint={type.hint}>
          <input type="number" inputMode="numeric" min={1} {...field('value')} />
        </Field>
        {form.discountType === 'PERCENT' && (
          <Field label="Giảm tối đa (₫)" hint="Để trống: không giới hạn số tiền giảm.">
            <input type="number" inputMode="numeric" min={1} {...field('cap')} />
          </Field>
        )}
        <Field label="Đơn tối thiểu (₫)" hint="Để trống: áp dụng cho mọi đơn.">
          <input type="number" inputMode="numeric" min={0} {...field('minOrder')} />
        </Field>
        <Field label="Số lượt dùng" required>
          <input type="number" inputMode="numeric" min={1} {...field('limit')} />
        </Field>
        <Field label="Hết hạn vào cuối ngày" hint={`Để trống: ${DEFAULT_VOUCHER_DAYS} ngày kể từ bây giờ.`}>
          <input type="date" {...field('endDay')} />
        </Field>
      </div>
      {error && <p role="alert" className="text-rose-700 font-bold">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer">Hủy</button>
        <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">
          {saving ? 'Đang tạo...' : 'Tạo mã'}
        </button>
      </div>
    </form>
  );
}
