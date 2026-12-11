'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { shopProfileSchema, type ShopDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { Field, inputClass } from '@/components/ui/Field';
import { coreApi } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';

/** Thông tin người mua thấy trên trang gian hàng. */
export function ShopProfileTab() {
  const { data: shop, ready, error, refresh } = useCoreResource('/me/shop', (data: { shop: ShopDto | null }) => data.shop, null, 60_000);
  if (!ready) return error ? <p className="text-rose-700 font-bold">{error.message}</p> : <ContentLoading label="Đang tải gian hàng..." />;
  if (!shop) return <p>Bạn chưa có gian hàng.</p>;
  return <ShopForm shop={shop} onSaved={refresh} />;
}

function ShopForm({ shop, onSaved }: { shop: ShopDto; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({ description: shop.description ?? '', openTime: shop.openTime, closeTime: shop.closeTime });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (name: keyof typeof form) => ({
    value: form[name], disabled: busy, className: inputClass,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm(current => ({ ...current, [name]: event.target.value }));
      setError(null);
    },
  });
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = shopProfileSchema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      await coreApi('/me/shop', { method: 'PUT', body: parsed.data });
      await onSaved().catch(() => {});
      notify.success('Đã lưu thông tin gian hàng.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="max-w-2xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-black text-base">{shop.shopName}</h2>
        <Link href={routes.shop(shop.sellerId)} className="text-amber-700 font-bold underline">Xem trang gian hàng</Link>
      </div>
      <Field label="Giới thiệu gian hàng" required hint={`${form.description.length}/500 ký tự`}>
        <textarea rows={4} maxLength={500} {...field('description')} placeholder="Bạn bán gì, nguồn hàng, bảo hành..." />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Giờ mở cửa" required><input type="time" {...field('openTime')} /></Field>
        <Field label="Giờ đóng cửa" required><input type="time" {...field('closeTime')} /></Field>
      </div>
      {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</p>}
      <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-50">{busy ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
    </form>
  );
}
