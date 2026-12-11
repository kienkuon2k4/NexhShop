'use client';

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { inputClass } from '@/components/ui/Field';
import { MAX_VARIANTS, type ProductFormValues } from '@/utils/product-form';

type Row = ProductFormValues['variants'][number];

/** Bảng phân loại của sản phẩm: mỗi dòng một phân loại với giá và tồn kho riêng. */
export function VariantsField({ name, rows, onNameChange, onRowsChange }: {
  name: string;
  rows: Row[];
  onNameChange: (name: string) => void;
  onRowsChange: (rows: Row[]) => void;
}) {
  const setRow = (index: number, change: Partial<Row>) => onRowsChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));

  return (
    <div className="space-y-3 border border-slate-200 rounded-2xl p-3.5 bg-slate-50/70">
      <label className="block">
        <span className="block font-bold text-slate-700 mb-1">Tên nhóm phân loại <span className="text-rose-500">*</span></span>
        <input value={name} maxLength={50} onChange={event => onNameChange(event.target.value)} placeholder="VD: Size, Màu sắc, Phiên bản" className={inputClass} />
      </label>

      <p className="font-bold text-slate-700">Các phân loại <span className="font-normal text-slate-500">(mỗi dòng: tên, giá bán ₫, tồn kho)</span></p>
      <ul className="space-y-2">
        {rows.map((row, index) => (
          <li key={index} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              value={row.label}
              maxLength={100}
              onChange={event => setRow(index, { label: event.target.value })}
              placeholder="Tên phân loại, VD: Size M"
              aria-label={`Tên phân loại ${index + 1}`}
              className={`${inputClass} basis-full sm:basis-0 sm:flex-1 min-w-0`}
            />
            <input
              type="number"
              inputMode="numeric"
              min={1000}
              step={1000}
              value={row.price}
              onChange={event => setRow(index, { price: event.target.value })}
              placeholder="Giá (₫)"
              aria-label={`Giá phân loại ${index + 1}`}
              className={`${inputClass} w-32! shrink-0 text-rose-700 font-bold`}
            />
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={row.stock}
              onChange={event => setRow(index, { stock: event.target.value })}
              placeholder="Tồn kho"
              aria-label={`Tồn kho phân loại ${index + 1}`}
              className={`${inputClass} w-24! shrink-0`}
            />
            <button
              type="button"
              onClick={() => onRowsChange(rows.filter((_, i) => i !== index))}
              aria-label={`Xóa phân loại ${index + 1}`}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>

      <button
        type="button"
        disabled={rows.length >= MAX_VARIANTS}
        onClick={() => onRowsChange([...rows, { label: '', price: rows.at(-1)?.price ?? '', stock: '' }])}
        className="px-3 py-2 rounded-xl border border-dashed border-slate-400 hover:border-amber-500 text-slate-700 font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-40"
      >
        <Plus className="w-3.5 h-3.5" /> Thêm phân loại
      </button>
      <p className="text-[11px] text-slate-500">Người mua phải chọn một phân loại khi mua. Tồn kho là số còn bán được của riêng phân loại đó.</p>
    </div>
  );
}
