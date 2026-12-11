'use client';

import React, { useState } from 'react';
import { AlertTriangle, PackagePlus } from 'lucide-react';
import { notify } from '@/lib/notify';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import type { Product } from '@/types';
import { lowStockItems, type LowStockItem } from '@/utils/order-ops';

/** Sản phẩm sắp hết hàng, kèm ô nhập thêm hàng và đổi ngưỡng cảnh báo. Không có sản phẩm nào thì không hiện gì. */
export function LowStockPanel({ products, catalog }: { products: Product[]; catalog: SellerCatalog }) {
  const items = lowStockItems(products);
  if (!items.length) return null;

  return (
    <section className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4 space-y-3" data-testid="low-stock-panel">
      <div>
        <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600" /> {items.length} mặt hàng sắp hết hàng
        </h3>
        <p className="text-slate-600 mt-0.5">Tồn kho đã xuống bằng hoặc thấp hơn ngưỡng cảnh báo. Số gợi ý nhập đưa tồn kho lên gấp 3 lần ngưỡng.</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[34rem]">
          <thead>
            <tr className="text-left text-slate-500 border-b border-amber-200">
              <th className="py-2 pr-2 font-semibold">Sản phẩm</th>
              <th className="py-2 px-2 font-semibold text-center">Còn</th>
              <th className="py-2 px-2 font-semibold text-center">Ngưỡng</th>
              <th className="py-2 pl-2 font-semibold text-right">Nhập thêm</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-100">
            {items.map(item => <LowStockRow key={`${item.product.id}|${item.variant ?? ''}`} item={item} catalog={catalog} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LowStockRow({ item: { product, variant, stock, threshold, suggestedQuantity, level }, catalog }: { item: LowStockItem; catalog: SellerCatalog }) {
  // Chưa gõ gì thì dùng số gợi ý (đổi theo tồn kho).
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = variant ? `${product.title} (${variant})` : product.title;

  const receive = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantity = Number(typed ?? suggestedQuantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return notify.error('Số lượng nhập phải là số nguyên dương.');
    setBusy(true);
    try {
      await catalog.adjustStock(product.id, quantity, variant);
      setTyped(null);
      notify.success(`Đã nhập thêm ${quantity} sản phẩm.`);
    } catch (error) {
      notify.error(error, 'Không nhập được hàng. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };
  const saveThreshold = async (value: string) => {
    const next = Number(value);
    if (!value.trim() || !Number.isSafeInteger(next) || next < 0 || next === threshold) return;
    try {
      await catalog.setLowStockThreshold(product.id, next);
      notify.success(`Đã đổi ngưỡng cảnh báo thành ${next}.`);
    } catch (error) {
      notify.error(error, 'Không lưu được ngưỡng cảnh báo.');
    }
  };

  return (
    <tr>
      <td className="py-2 pr-2 max-w-[18rem]">
        <span className="block font-semibold text-slate-900 truncate" title={name}>{product.title}</span>
        {variant && <span className="block text-slate-600 truncate">{variant}</span>}
        <span className={`font-bold ${level === 'OUT' ? 'text-rose-700' : 'text-amber-700'}`}>{level === 'OUT' ? 'Hết hàng' : 'Sắp hết'}</span>
      </td>
      <td className="py-2 px-2 text-center font-black text-slate-900">{stock}</td>
      <td className="py-2 px-2 text-center">
        <input
          type="number"
          min={0}
          key={threshold}
          defaultValue={threshold}
          onBlur={event => void saveThreshold(event.target.value)}
          className="w-16 px-1.5 py-1 border border-slate-300 rounded-lg text-center bg-white"
          aria-label={`Ngưỡng cảnh báo của ${name}`}
        />
      </td>
      <td className="py-2 pl-2">
        <form onSubmit={receive} className="flex justify-end gap-1.5">
          <input
            type="number"
            min={1}
            value={typed ?? suggestedQuantity}
            onChange={event => setTyped(event.target.value)}
            className="w-20 px-1.5 py-1 border border-slate-300 rounded-lg text-center font-bold bg-white"
            aria-label={`Số lượng nhập thêm cho ${name}`}
          />
          <button type="submit" disabled={busy} className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-700 text-white font-bold rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60">
            <PackagePlus className="w-3.5 h-3.5" /> Nhập kho
          </button>
        </form>
      </td>
    </tr>
  );
}
