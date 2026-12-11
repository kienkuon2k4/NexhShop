'use client';

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { SalesChart } from '@/components/seller/SalesChart';
import { StatTile } from '@/components/seller/OverviewTab';
import { inputClass } from '@/components/ui/Field';
import { coreApi } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreOrders } from '@/lib/use-core-orders';
import { useCoreResource } from '@/lib/use-core-resource';
import { formatVND } from '@/utils/format';
import { financeCsv, shopFinances, sumFinances, type ShopFinance } from '@/utils/platform-finance';
import { dailySales, dayOf } from '@/utils/seller-stats';
import { useShops } from './ShopsTab';

/** Số đơn tối đa server trả về. */
const ORDER_LIMIT = 500;

function downloadCsv(rows: ShopFinance[]) {
  const url = URL.createObjectURL(new Blob([financeCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `doanh-so-nextshop-${dayOf(Date.now())}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Doanh số toàn sàn, doanh số từng gian hàng và tỉ lệ phí sàn. */
export function FinanceTab() {
  const { data: shops, ready: shopsReady } = useShops();
  const { orders, ready, loadedAt } = useCoreOrders('/admin/orders', 30_000);
  if (!ready || !shopsReady) return <ContentLoading label="Đang tải số liệu..." />;

  const rows = shopFinances(shops, orders);
  const total = sumFinances(rows);
  return (
    <div className="space-y-6">
      {orders.length >= ORDER_LIMIT && <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">Số liệu chỉ tính trên {ORDER_LIMIT} đơn gần nhất.</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Doanh số" value={formatVND(total.gmv)} hint="Tiền hàng, không tính đơn hủy và chưa thanh toán" />
        <StatTile label="Phí sàn" value={formatVND(total.commission)} hint="Theo tỉ lệ chốt lúc đặt từng đơn" />
        <StatTile label="Đơn hàng" value={String(total.orders)} hint={`${total.items} sản phẩm`} />
        <StatTile label="Hoàn tiền" value={formatVND(total.refunded)} hint="Các yêu cầu trả hàng đã duyệt" />
      </div>
      <CommissionForm />
      <SalesChart data={dailySales(orders, 30, loadedAt)} />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-black text-sm">Doanh số từng gian hàng</h2>
            <p className="text-slate-500">Tiền shop thực nhận xem ở mục Thanh toán.</p>
          </div>
          <button type="button" onClick={() => downloadCsv(rows)} className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold flex items-center gap-1.5 cursor-pointer"><Download className="w-4 h-4" /> Tải CSV</button>
        </div>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[40rem] tabular-nums">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200">
                <th className="p-2 text-left font-semibold">Gian hàng</th>
                {['Đơn', 'Sản phẩm bán', 'Doanh số', 'Phí sàn', 'Hoàn tiền'].map(label => <th key={label} className="p-2 text-right font-semibold">{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...rows, total].map(row => (
                <tr key={row.sellerId} className={row === total ? 'font-black' : ''}>
                  <td className="p-2">{row.shopName}</td>
                  <td className="p-2 text-right">{row.orders}</td>
                  <td className="p-2 text-right">{row.items}</td>
                  <td className="p-2 text-right font-bold">{formatVND(row.gmv)}</td>
                  <td className="p-2 text-right">{formatVND(row.commission)}</td>
                  <td className="p-2 text-right">{formatVND(row.refunded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function CommissionForm() {
  const { data: rate, refresh } = useCoreResource<number | null>('/finance/commission', (data: { rate: number }) => data.rate, null, 60_000);
  /** null: chưa sửa, ô nhập hiện tỉ lệ trên server. */
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !draft) return;
    setSaving(true);
    try {
      await coreApi('/admin/finance/commission', { method: 'PUT', body: { rate: Number(draft) } });
      await refresh().catch(() => {});
      setDraft(null);
      notify.success(`Phí sàn của các đơn mới là ${Number(draft)}%.`);
    } catch (error) {
      notify.error(error, 'Không cập nhật được phí sàn.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-black text-sm">Tỉ lệ phí sàn</h2>
        <p className="text-slate-500">Tính trên tiền hàng. Đổi tỉ lệ chỉ áp dụng cho đơn đặt sau đó.</p>
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="sr-only">Phí sàn (%)</span>
          <input type="number" min={0} max={50} step={0.1} value={draft ?? rate ?? ''} onChange={event => setDraft(event.target.value)} className={`${inputClass} max-w-24`} /> %
        </label>
        <button type="submit" disabled={saving || !draft || Number(draft) === rate} className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Áp dụng</button>
      </div>
    </form>
  );
}
