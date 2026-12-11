'use client';

import React, { useState } from 'react';
import type { PayoutDto, SellerBalanceDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { confirmDialog, notify, promptDialog } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import { formatVND } from '@/utils/format';

type Overview = { balances: SellerBalanceDto[]; payouts: PayoutDto[] };
const EMPTY: Overview = { balances: [], payouts: [] };

/** Số dư các shop, lập lệnh chi, ghi đã chuyển khoản (mã giao dịch) hoặc hủy lệnh. */
export function PayoutsPanel() {
  const { data, ready, error, refresh } = useCoreResource('/admin/payouts', (overview: Overview) => overview, EMPTY, 30_000);
  const [busy, setBusy] = useState(false);

  const act = async (path: string, body?: object) => {
    setBusy(true);
    try {
      await coreApi(path, { method: 'POST', body });
      await refresh().catch(() => {});
    } catch (failure) {
      notify.error(failure, 'Không thực hiện được.');
    } finally {
      setBusy(false);
    }
  };
  const pay = async (payout: PayoutDto) => {
    const bankReference = await promptDialog({
      title: `Đã chuyển ${formatVND(payout.amount)}?`, label: 'Mã giao dịch ngân hàng', required: true, maxLength: 100, confirmLabel: 'Xác nhận đã chuyển',
    });
    if (bankReference) await act(`/admin/payouts/${encodeURIComponent(payout.id)}/paid`, { bankReference });
  };
  const cancel = async (payout: PayoutDto) => {
    if (await confirmDialog({
      title: 'Hủy lệnh chi?', message: `${formatVND(payout.amount)} trở lại số dư rút được của ${payout.shopName || payout.sellerId}.`,
      confirmLabel: 'Hủy lệnh chi', cancelLabel: 'Giữ lại', danger: true,
    })) await act(`/admin/payouts/${encodeURIComponent(payout.id)}/cancel`);
  };

  return (
    <section className="space-y-3">
      <h2 className="font-black text-sm">Chi trả cho shop</h2>
      {!ready ? <p className={error ? 'text-rose-700 font-bold' : 'text-slate-500'}>{error?.message ?? 'Đang tải...'}</p> : (
        <>
          {data.payouts.filter(payout => payout.status === 'PENDING').map(payout => (
            <div key={payout.id} className="flex flex-wrap items-center gap-2 border border-amber-200 bg-amber-50 rounded-xl p-3">
              <span className="flex-1">Chờ chuyển <strong>{formatVND(payout.amount)}</strong> cho <strong>{payout.shopName || payout.sellerId}</strong></span>
              <button type="button" disabled={busy} onClick={() => void pay(payout)} className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">Đã chuyển khoản</button>
              <button type="button" disabled={busy} onClick={() => void cancel(payout)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer disabled:opacity-60">Hủy</button>
            </div>
          ))}
          {data.balances.length === 0 ? <p className="text-slate-500">Chưa có doanh thu cần quyết toán.</p> : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[40rem] tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="p-2 text-left font-semibold">Shop</th>
                    {['Rút được', 'Chờ hết hạn trả hàng', 'Đang chi', 'Đã chi'].map(label => <th key={label} className="p-2 text-right font-semibold">{label}</th>)}
                    <th><span className="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.balances.map(balance => (
                    <tr key={balance.sellerId}>
                      <td className="p-2 font-bold">{balance.shopName || balance.sellerId}</td>
                      <td className="p-2 text-right font-bold text-emerald-700">{formatVND(balance.available)}</td>
                      <td className="p-2 text-right">{formatVND(balance.pending)}</td>
                      <td className="p-2 text-right">{formatVND(balance.inPayout)}</td>
                      <td className="p-2 text-right">{formatVND(balance.paidOut)}</td>
                      <td className="p-2 text-right">
                        <button type="button" disabled={busy || balance.available <= 0} onClick={() => void act('/admin/payouts', { sellerId: balance.sellerId })}
                          className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Lập lệnh chi</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
