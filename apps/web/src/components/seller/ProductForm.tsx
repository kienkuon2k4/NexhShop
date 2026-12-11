'use client';

import React, { useRef, useState } from 'react';
import { Field, inputClass } from '@/components/ui/Field';
import { notify } from '@/lib/notify';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import type { Product } from '@/types';
import { CATEGORY_LABELS, isCategory } from '@/utils/catalog-filter';
import { EMPTY_PRODUCT_FORM, productFormOf, readProductForm, type ProductFormValues } from '@/utils/product-form';
import { ProductImagesField } from './ProductImagesField';
import { VariantsField } from './VariantsField';

const newProductId = () => `prod-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Đăng sản phẩm mới, hoặc sửa `product`. `onSaved(pending)`: đã lưu; `pending` là phải chờ quản trị viên duyệt. */
export function ProductForm({ product, shopName, save, onSaved, onCancel }: {
  product?: Product;
  shopName: string;
  save: SellerCatalog['save'];
  onSaved: (pending: boolean) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<ProductFormValues>(() => (product ? productFormOf(product) : EMPTY_PRODUCT_FORM));
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Mã của sản phẩm mới: bấm lại sau lỗi mạng dùng lại mã cũ nên không đăng trùng.
  const newId = useRef<string | null>(null);

  const set = <K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) => setForm(current => ({ ...current, [key]: value }));
  const text = (key: 'title' | 'brand' | 'price' | 'originalPrice' | 'stock' | 'bulletPoints' | 'description') => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, event.target.value),
    className: inputClass,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const result = readProductForm(form, shopName);
    setError('error' in result ? result.error : null);
    if ('error' in result) return;
    setSaving(true);
    try {
      newId.current ??= newProductId();
      const { pending, stockError } = await save(result.draft, product, newId.current);
      notify.success(pending
        ? 'Nội dung cần quản trị viên duyệt. Theo dõi ở mục "Chờ duyệt".'
        : product ? 'Đã lưu sản phẩm.' : 'Đã đăng sản phẩm.');
      if (stockError) notify.error(`Chưa đổi được tồn kho: ${stockError}`);
      onSaved(pending);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được sản phẩm. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 text-xs">
      <Field label="Tên sản phẩm" required>
        <input {...text('title')} maxLength={250} placeholder="VD: Máy xay sinh tố cầm tay 500W" />
      </Field>

      <ProductImagesField
        images={form.images}
        onChange={update => setForm(current => ({ ...current, images: update(current.images) }))}
        uploading={uploading}
        onUploading={delta => setUploading(count => count + delta)}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Ngành hàng" required>
          <select value={form.category} onChange={event => { if (isCategory(event.target.value)) set('category', event.target.value); }} className={inputClass}>
            {Object.entries(CATEGORY_LABELS).map(([category, label]) => <option key={category} value={category}>{label}</option>)}
          </select>
        </Field>
        <Field label="Thương hiệu">
          <input {...text('brand')} maxLength={100} placeholder={shopName} />
        </Field>
      </div>

      <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={form.hasVariants}
          onChange={event => setForm(current => ({
            ...current,
            hasVariants: event.target.checked,
            variants: current.variants.length ? current.variants : [{ label: '', price: current.price, stock: current.stock }],
          }))}
          className="w-4 h-4 accent-amber-500"
        />
        Có nhiều phân loại (size, màu, phiên bản...)
      </label>
      {form.hasVariants && (
        <VariantsField name={form.variantName} rows={form.variants} onNameChange={name => set('variantName', name)} onRowsChange={rows => set('variants', rows)} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {!form.hasVariants && (
          <Field label="Giá bán (₫)" required>
            <input type="number" inputMode="numeric" min={1000} step={1000} {...text('price')} placeholder="450000" />
          </Field>
        )}
        <Field label="Giá gốc (₫)" hint="Hiện gạch ngang. Để trống nếu không giảm giá.">
          <input type="number" inputMode="numeric" min={1000} step={1000} {...text('originalPrice')} />
        </Field>
        {!form.hasVariants && (
          <Field label="Tồn kho" required hint={product ? 'Số còn bán được (đã trừ hàng giữ cho đơn chưa giao).' : undefined}>
            <input type="number" inputMode="numeric" min={0} {...text('stock')} placeholder="100" />
          </Field>
        )}
      </div>

      <Field label="Đặc điểm nổi bật" hint="Mỗi dòng là một ý.">
        <textarea rows={4} {...text('bulletPoints')} />
      </Field>
      <Field label="Mô tả chi tiết">
        <textarea rows={5} maxLength={10_000} {...text('description')} />
      </Field>

      {error && <p role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-bold">{error}</p>}

      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={onCancel} className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold cursor-pointer">Hủy</button>
        <button
          type="submit"
          disabled={saving || uploading > 0}
          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {saving ? 'Đang lưu...' : uploading > 0 ? 'Đang tải ảnh...' : product ? 'Lưu thay đổi' : 'Đăng sản phẩm'}
        </button>
      </div>
    </form>
  );
}
