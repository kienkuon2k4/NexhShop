'use client';

import React from 'react';
import { SHOP_CATEGORY_LABELS, type ShopDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { formatDate } from '@/lib/core-api';
import { useCoreResource } from '@/lib/use-core-resource';

const NO_SHOPS: ShopDto[] = [];
export const useShops = () => useCoreResource('/admin/shops', (data: { shops: ShopDto[] }) => data.shops, NO_SHOPS, 30_000);

/** Các gian hàng đang hoạt động. */
export function ShopsTab() {
  const { data: shops, ready } = useShops();
  if (!ready) return <ContentLoading />;
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[44rem] text-left">
        <thead>
          <tr className="text-slate-500 border-b border-slate-200">
            {['Gian hàng', 'Chủ shop', 'Điện thoại', 'Ngành hàng', 'Tham gia'].map(label => <th key={label} className="p-2 font-semibold">{label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shops.map(shop => (
            <tr key={shop.sellerId}>
              <td className="p-2 font-bold">{shop.shopName} {shop.isMall && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px]">Mall</span>}</td>
              <td className="p-2">{shop.owner?.name ?? shop.sellerId}<span className="block text-slate-500">{shop.owner?.email}</span></td>
              <td className="p-2">{shop.phone}</td>
              <td className="p-2">{SHOP_CATEGORY_LABELS[shop.category]}</td>
              <td className="p-2">{formatDate(shop.joinedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
