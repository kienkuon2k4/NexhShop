'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, ListTodo, Trophy } from 'lucide-react';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import type { SellerTab } from '@/components/marketplace/routes';
import { ProductImage } from '@/components/ui/ProductImage';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import type { BuyerOrder } from '@/types';
import { formatVND } from '@/utils/format';
import { lowStockItems } from '@/utils/order-ops';
import { dailySales, shopRating, shopStats } from '@/utils/seller-stats';
import { SalesChart } from './SalesChart';
import SellerPayoutsPanel from './SellerPayoutsPanel';

/** Tình hình gian hàng: số liệu chính, việc cần làm, doanh số theo ngày, sản phẩm bán chạy và tiền quyết toán. */
export function OverviewTab({ orders, ready, loadedAt, catalog, onOpenTab }: {
  orders: BuyerOrder[];
  ready: boolean;
  /** Thời điểm tải đơn, làm mốc "tháng này" và "hôm nay". */
  loadedAt: number;
  catalog: SellerCatalog;
  onOpenTab: (tab: SellerTab) => void;
}) {
  if (!ready || !catalog.ready) return <ContentLoading label="Đang tải số liệu gian hàng..." />;

  const { products, pending, rejected } = catalog;
  const stats = shopStats(orders, loadedAt);
  const rating = shopRating(products);
  const waitingReturns = orders.flatMap(order => order.returns ?? []).filter(item => item.status === 'REQUESTED').length;
  const todos: { tab: SellerTab; count: number; text: string }[] = [
    { tab: 'orders', count: stats.toConfirm, text: 'đơn chờ xác nhận' },
    { tab: 'orders', count: stats.packing, text: 'đơn đang đóng hàng, chờ bàn giao vận chuyển' },
    { tab: 'orders', count: waitingReturns, text: 'yêu cầu trả hàng chờ xử lý' },
    { tab: 'products', count: lowStockItems(products).length, text: 'sản phẩm sắp hết hàng' },
    { tab: 'products', count: rejected.length, text: 'sản phẩm bị từ chối duyệt' },
    { tab: 'products', count: pending.length, text: 'sản phẩm đang chờ quản trị viên duyệt' },
  ];
  const openTodos = todos.filter(todo => todo.count > 0);
  const best = [...products].filter(product => product.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Doanh số tháng này" value={formatVND(stats.monthRevenue)} hint={`${stats.monthOrders} đơn, không tính đơn hủy và chưa thanh toán`} />
        <StatTile label="Đơn cần xử lý" value={String(stats.toConfirm + stats.packing)} hint={`${stats.toConfirm} chờ xác nhận, ${stats.packing} đang đóng hàng`} />
        <StatTile label="Tỉ lệ hủy đơn" value={stats.total ? `${Math.round((stats.cancelled / stats.total) * 1000) / 10}%` : '—'} hint={`${stats.cancelled} trên ${stats.total} đơn`} />
        <StatTile label="Đánh giá gian hàng" value={rating.count ? `${rating.average}/5 ★` : '—'} hint={rating.count ? `${rating.count} đánh giá của người mua` : 'Chưa có đánh giá'} />
      </div>

      <section className="rounded-2xl border border-slate-200 p-4 space-y-2">
        <h3 className="font-black text-slate-900 text-sm flex items-center gap-2"><ListTodo className="w-4 h-4 text-amber-600" /> Việc cần làm</h3>
        {openTodos.length === 0 ? (
          <p className="text-emerald-700 font-semibold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Không có việc nào đang chờ.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {openTodos.map(todo => (
              <li key={todo.text}>
                <button type="button" onClick={() => onOpenTab(todo.tab)} className="w-full py-2 flex items-center justify-between gap-2 text-left text-slate-700 hover:text-slate-950 cursor-pointer">
                  <span><strong className="text-rose-700">{todo.count}</strong> {todo.text}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SalesChart data={dailySales(orders, 30, loadedAt)} />

      {best.length > 0 && (
        <section className="rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="font-black text-slate-900 text-sm flex items-center gap-2"><Trophy className="w-4 h-4 text-amber-600" /> Bán chạy nhất</h3>
          <ol className="divide-y divide-slate-100">
            {best.map(product => (
              <li key={product.id} className="py-2 flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative">
                  <ProductImage src={product.image} alt="" sizes="36px" category={product.category} />
                </span>
                <span className="flex-1 min-w-0 truncate font-semibold text-slate-900">{product.title}</span>
                <span className="text-slate-600 shrink-0">Đã bán <strong className="text-slate-900">{product.soldCount}</strong></span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 p-4"><SellerPayoutsPanel /></section>
    </div>
  );
}

export const StatTile = ({ label, value, hint }: { label: string; value: string; hint: string }) => (
  <div className="rounded-2xl border border-slate-200 p-4">
    <p className="text-slate-500 font-medium">{label}</p>
    <p className="text-xl sm:text-2xl font-black text-slate-900 mt-1">{value}</p>
    <p className="text-slate-500 text-[11px] mt-1">{hint}</p>
  </div>
);
