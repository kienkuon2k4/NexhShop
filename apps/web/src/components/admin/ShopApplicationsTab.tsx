'use client';

import React, { useState } from 'react';
import { SHOP_CATEGORY_LABELS, type ShopCategory } from '@nextshop/contracts';
import { useAuth, type ShopApplication } from '@/context/AuthContext';
import { notify, promptDialog } from '@/lib/notify';

const STATUS: Record<ShopApplication['status'], { label: string; className: string }> = {
  PENDING: { label: 'Chờ duyệt', className: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: 'Đã duyệt', className: 'bg-emerald-100 text-emerald-800' },
  REJECTED: { label: 'Đã từ chối', className: 'bg-rose-100 text-rose-800' },
};

/** Hồ sơ mở gian hàng của người mua. */
export function ShopApplicationsTab() {
  const { pendingShops: applications, approveShop, rejectShop } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);

  const decide = async (application: ShopApplication, approve: boolean) => {
    let reason: string | null = null;
    if (!approve) {
      reason = await promptDialog({
        title: `Từ chối hồ sơ "${application.shopName}"?`, label: 'Lý do (người nộp sẽ thấy)', maxLength: 300, confirmLabel: 'Từ chối', danger: true,
      });
      if (reason === null) return;
    }
    setBusyId(application.id);
    try {
      if (approve) await approveShop(application.id);
      else await rejectShop(application.id, reason || undefined);
      notify.success(approve ? `Đã duyệt gian hàng "${application.shopName}".` : `Đã từ chối hồ sơ "${application.shopName}".`);
    } catch (error) {
      notify.error(error, 'Không xử lý được hồ sơ. Vui lòng thử lại.');
    } finally {
      setBusyId(null);
    }
  };

  if (applications.length === 0) return <p className="p-8 text-center text-slate-500">Chưa có hồ sơ mở gian hàng nào.</p>;
  return (
    <ul className="space-y-3">
      {applications.map(application => (
        <li key={application.id} className={`p-4 rounded-xl border space-y-3 ${application.status === 'PENDING' ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">{application.shopName}</strong>
              <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${STATUS[application.status].className}`}>{STATUS[application.status].label}</span>
              <span className="text-slate-500">{application.createdAt}</span>
            </p>
            {application.status === 'PENDING' && (
              <span className="flex gap-2">
                <button type="button" disabled={busyId === application.id} onClick={() => void decide(application, true)} className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">Duyệt</button>
                <button type="button" disabled={busyId === application.id} onClick={() => void decide(application, false)} className="px-4 py-2 rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 font-bold cursor-pointer disabled:opacity-60">Từ chối</button>
              </span>
            )}
          </div>
          <p className="text-slate-700">{application.description}</p>
          {application.status === 'REJECTED' && application.rejectReason && <p className="text-rose-700 font-semibold">Lý do từ chối: {application.rejectReason}</p>}
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1">
            <Fact label="Người nộp" value={`${application.userName} (${application.userEmail})`} />
            <Fact label="Ngành hàng" value={SHOP_CATEGORY_LABELS[application.category as ShopCategory] ?? application.category} />
            <Fact label="Điện thoại" value={application.phone} />
            <Fact label="MST / CCCD" value={application.taxOrId} />
            <Fact label="Giờ mở cửa" value={`${application.openTime} - ${application.closeTime}`} />
            <Fact label="Địa chỉ lấy hàng" value={application.address} />
          </dl>
        </li>
      ))}
    </ul>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="flex gap-1.5">
    <dt className="text-slate-500 shrink-0">{label}:</dt>
    <dd className="font-semibold text-slate-900 break-words min-w-0">{value}</dd>
  </div>
);
