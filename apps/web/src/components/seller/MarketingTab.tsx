'use client';

import React from 'react';
import { useSearchParams } from 'next/navigation';
import { Flame, Tag, Zap } from 'lucide-react';
import { SELLER_SUBTABS, pick, replaceQuery, type SellerSubTab } from '@/components/marketplace/routes';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import { BoostPanel } from './BoostPanel';
import { FlashSalePanel } from './FlashSalePanel';
import { VoucherPanel } from './VoucherPanel';

const SUBTABS: Record<SellerSubTab, { label: string; icon: typeof Zap }> = {
  boost: { label: 'Đẩy top', icon: Zap },
  flashsale: { label: 'Flash sale', icon: Flame },
  vouchers: { label: 'Mã giảm giá', icon: Tag },
};

/** Quảng bá và khuyến mãi; mục đang mở nằm trên URL (?subtab=). */
export function MarketingTab({ catalog }: { catalog: SellerCatalog }) {
  const subTab = pick(SELLER_SUBTABS, useSearchParams().get('subtab')) ?? 'boost';
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Công cụ khuyến mãi">
        {SELLER_SUBTABS.map(id => {
          const { label, icon: Icon } = SUBTABS[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={subTab === id}
              onClick={() => replaceQuery({ subtab: id })}
              className={`px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${subTab === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          );
        })}
      </div>
      {subTab === 'boost' && <BoostPanel catalog={catalog} />}
      {subTab === 'flashsale' && <FlashSalePanel catalog={catalog} />}
      {subTab === 'vouchers' && <VoucherPanel />}
    </div>
  );
}
