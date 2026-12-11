'use client';

import React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, BarChart3, CreditCard, FileCheck, Flame, Headphones, ShieldAlert, ShieldCheck, Store } from 'lucide-react';
import type { FlashSaleRequestDto, ModerationEntryDto } from '@nextshop/contracts';
import { ADMIN_TABS, pick, replaceQuery, routes, type AdminTab } from '@/components/marketplace/routes';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { useCoreResource } from '@/lib/use-core-resource';
import type { User } from '@/types';
import { toModerationEntry, type ModerationEntry } from '@/utils/moderation';
import { FinanceTab } from './FinanceTab';
import { FlashSalesTab } from './FlashSalesTab';
import { ModerationPanel } from './ModerationPanel';
import { PaymentIssuesPanel } from './PaymentIssuesPanel';
import { PayoutsPanel } from './PayoutsPanel';
import { ShopApplicationsTab } from './ShopApplicationsTab';
import { ShopsTab } from './ShopsTab';
import { SupportInbox } from './SupportInbox';

const TABS: Record<AdminTab, { label: string; icon: typeof Store }> = {
  pending: { label: 'Hồ sơ mở shop', icon: FileCheck },
  active_shops: { label: 'Gian hàng', icon: Store },
  analytics: { label: 'Doanh số', icon: BarChart3 },
  live_chat: { label: 'Hỗ trợ', icon: Headphones },
  moderation: { label: 'Kiểm duyệt', icon: ShieldCheck },
  flash_sales: { label: 'Flash sale', icon: Flame },
  payments: { label: 'Thanh toán', icon: CreditCard },
};
const NO_ENTRIES: ModerationEntry[] = [];
const NO_REQUESTS: FlashSaleRequestDto[] = [];

/** Cổng quản trị; tab đang mở nằm trên URL (?tab=). */
export function AdminDashboard({ user }: { user: User }) {
  const tab = pick(ADMIN_TABS, useSearchParams().get('tab')) ?? 'pending';
  const { pendingShops } = useAuth();
  const { conversations } = useChat();
  const moderation = useCoreResource('/admin/moderation', (data: { entries: ModerationEntryDto[] }) => data.entries.map(toModerationEntry), NO_ENTRIES);
  const flashSales = useCoreResource('/admin/flash-sales', (data: { flashSales: FlashSaleRequestDto[] }) => data.flashSales, NO_REQUESTS);
  /** Số việc đang chờ ở từng mục. */
  const waiting: Partial<Record<AdminTab, number>> = {
    pending: pendingShops.filter(item => item.status === 'PENDING').length,
    live_chat: conversations.reduce((sum, item) => sum + item.unreadCountForAdmin, 0),
    moderation: moderation.data.filter(entry => entry.status === 'pending').length,
    flash_sales: flashSales.data.filter(request => request.status === 'PENDING').length,
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 text-xs">
      <header className="bg-slate-950 text-white px-4 py-3 sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center shrink-0"><ShieldAlert className="w-4 h-4" /></span>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm">Cổng quản trị NextShop</h1>
              <p className="text-slate-300 text-[11px] truncate">{user.name}</p>
            </div>
          </div>
          <Link href={routes.home()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold shrink-0">
            <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Về trang mua sắm</span>
          </Link>
        </div>
      </header>
      <div className="max-w-[1400px] mx-auto px-3 sm:px-4 py-5 space-y-4">
        <nav aria-label="Mục quản trị" className="bg-white rounded-xl border border-slate-200 shadow-sm p-1.5 flex gap-2 overflow-x-auto">
          {ADMIN_TABS.map(id => {
            const { label, icon: Icon } = TABS[id];
            return (
              <button key={id} type="button" onClick={() => replaceQuery({ tab: id === 'pending' ? undefined : id })} aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-bold cursor-pointer shrink-0 ${tab === id ? 'bg-[#273142] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'}`}>
                <Icon className="w-4 h-4 text-amber-400" /> {label}
                {!!waiting[id] && <span className="px-1.5 rounded-full bg-rose-600 text-white text-[10px]">{waiting[id]}</span>}
              </button>
            );
          })}
        </nav>
        <main className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">
          {tab === 'pending' && <ShopApplicationsTab />}
          {tab === 'active_shops' && <ShopsTab />}
          {tab === 'analytics' && <FinanceTab />}
          {tab === 'live_chat' && <SupportInbox />}
          {tab === 'moderation' && <ModerationPanel entries={moderation.data} ready={moderation.ready} refresh={moderation.refresh} />}
          {tab === 'flash_sales' && <FlashSalesTab requests={flashSales.data} ready={flashSales.ready} refresh={flashSales.refresh} />}
          {tab === 'payments' && <div className="space-y-8"><PayoutsPanel /><PaymentIssuesPanel /></div>}
        </main>
      </div>
    </div>
  );
}
