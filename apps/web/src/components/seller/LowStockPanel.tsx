'use client';

import React, { useState } from 'react';
import { AlertTriangle, PackagePlus } from 'lucide-react';
import { lowStockItems } from '@/utils/order-ops';
import type { Product } from '@/types';

export const LowStockPanel: React.FC<{
  products: Product[];
  onAdjustStock: (productId: string, delta: number) => Promise<boolean>;
  onSetThreshold: (productId: string, threshold: number) => Promise<void>;
}> = ({ products, onAdjustStock, onSetThreshold }) => {
  const items = lowStockItems(products);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  const saveThreshold = (productId: string, current: number, raw: string) => {
    const threshold = Math.floor(Number(raw));
    if (!Number.isSafeInteger(threshold) || threshold < 0 || threshold === current) return;
    onSetThreshold(productId, threshold).catch(error => {
      setMessage(error instanceof Error ? error.message : 'Không lưu được ngưỡng cảnh báo.');
    });
  };

  const receive = async (productId: string, title: string, suggested: number) => {
    const qty = Number(amounts[productId] ?? suggested);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      setMessage('Số lượng nhập phải là số nguyên dương.');
      return;
    }
    if (await onAdjustStock(productId, qty)) {
      setMessage(`Đã nhập thêm ${qty} sản phẩm "${title}".`);
      setAmounts(a => {
        const next = { ...a };
        delete next[productId];
        return next;
      });
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3" data-testid="low-stock-panel">
      <div className="flex items-center justify-between">
        <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <span>Cảnh Báo Tồn Kho Thấp</span>
        </h3>
        <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${items.length ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
          {items.length ? `${items.length} sản phẩm cần nhập thêm` : 'Tồn kho ổn định'}
        </span>
      </div>
      <p className="text-[11px] text-slate-500">
        Sản phẩm có tồn kho nhỏ hơn hoặc bằng ngưỡng sẽ hiện ở đây. Số lượng gợi ý nhập giúp tồn kho đạt gấp 3 lần ngưỡng.
      </p>
      {message && <div className="text-xs font-semibold text-emerald-700" role="status">{message}</div>}

      {items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 pr-2">Sản phẩm</th>
                <th className="py-2 px-2 text-center">Tồn</th>
                <th className="py-2 px-2 text-center">Ngưỡng</th>
                <th className="py-2 px-2 text-center">Nhập thêm</th>
                <th className="py-2 pl-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map(({ product, stock, threshold, suggestedQuantity, level }) => (
                <tr key={product.id}>
                  <td className="py-2 pr-2 max-w-[260px]">
                    <div className="font-semibold text-slate-900 truncate">{product.title}</div>
                    <span className={`text-[10px] font-bold ${level === 'OUT' ? 'text-rose-700' : 'text-amber-700'}`}>
                      {level === 'OUT' ? 'Hết hàng' : 'Sắp hết'}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-center font-black text-slate-900">{stock}</td>
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      min={0}
                      defaultValue={threshold}
                      onBlur={e => saveThreshold(product.id, threshold, e.target.value)}
                      className="w-14 px-1.5 py-1 border border-slate-300 rounded-lg text-center"
                      aria-label={`Ngưỡng cảnh báo ${product.title}`}
                    />
                  </td>
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      min={1}
                      value={amounts[product.id] ?? String(suggestedQuantity)}
                      onChange={e => setAmounts(a => ({ ...a, [product.id]: e.target.value }))}
                      className="w-16 px-1.5 py-1 border border-slate-300 rounded-lg text-center font-bold"
                      aria-label={`Số lượng nhập ${product.title}`}
                    />
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <button
                      onClick={() => receive(product.id, product.title, suggestedQuantity)}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-700 text-white font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <PackagePlus className="w-3.5 h-3.5" /> Nhập kho
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
