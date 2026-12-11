import React from 'react';
import { Field, inputClass } from '@/components/ui/Field';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';

/** Tiêu đề của một công cụ khuyến mãi, kèm nút tạo mới. */
export const PanelHeader = ({ title, text, action }: { title: string; text: string; action: React.ReactNode }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div className="max-w-2xl">
      <h2 className="font-black text-slate-900 text-sm">{title}</h2>
      <p className="text-slate-600 mt-0.5 leading-relaxed">{text}</p>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const ProductSelect = ({ products, value, onChange }: { products: Product[]; value: string; onChange: (id: string) => void }) => (
  <Field label="Sản phẩm" required>
    <select value={value} onChange={event => onChange(event.target.value)} className={inputClass}>
      {products.map(product => <option key={product.id} value={product.id}>{product.title} ({formatVND(product.price)})</option>)}
    </select>
  </Field>
);
