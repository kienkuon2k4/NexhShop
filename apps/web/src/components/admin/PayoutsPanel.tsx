'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PayoutDto, SellerBalanceDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { formatVND } from '@/utils/format';

type Overview = { balances: SellerBalanceDto[]; payouts: PayoutDto[] };

/** Quản trị viên: số dư các shop, lập lệnh chi, ghi đã chuyển khoản (mã giao dịch) hoặc hủy lệnh. */
export default function PayoutsPanel() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await coreApi<Overview>('/admin/payouts'));
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Không tải được số dư các shop.');
    }
  }, []);

  useEffect(() => {
    // Dữ liệu của service payment, tải khi mở tab.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const act = async (path: string, body?: object) => {
    setBusy(true);
    try {
      await coreApi(path, { method: 'POST', body });
      await load();
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Không thực hiện được.');
    } finally {
      setBusy(false);
    }
  };

  if (!overview) return <p className="p-4 text-xs text-slate-500">Đang tải số dư các shop...</p>;
  return (
    <div className="p-4 space-y-3 text-xs">
      <h3 className="font-extrabold text-slate-900 text-sm">Chi trả cho shop</h3>
      {overview.balances.length === 0 ? <p className="text-slate-500">Chưa có doanh thu cần quyết toán.</p> : (
        <table className="w-full border border-slate-200 rounded-xl bg-white">
          <thead className="bg-slate-50 text-slate-500">
            <tr><th className="p-2 text-left">Shop</th><th className="p-2 text-right">Rút được</th><th className="p-2 text-right">Chờ</th>
              <th className="p-2 text-right">Đang chi</th><th className="p-2 text-right">Đã chi</th><th /></tr>
          </thead>
          <tbody>
            {overview.balances.map(balance => (
              <tr key={balance.sellerId} className="border-t border-slate-100">
                <td className="p-2 font-bold">{balance.shopName || balance.sellerId}</td>
                <td className="p-2 text-right font-black text-emerald-700">{formatVND(balance.available)}</td>
                <td className="p-2 text-right">{formatVND(balance.pending)}</td>
                <td className="p-2 text-right">{formatVND(balance.inPayout)}</td>
                <td className="p-2 text-right">{formatVND(balance.paidOut)}</td>
                <td className="p-2 text-right">
                  <button type="button" disabled={busy || balance.available <= 0}
                    onClick={() => act('/admin/payouts', { sellerId: balance.sellerId })}
                    className="px-2 py-1 rounded bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-40">
                    Lập lệnh chi
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {overview.payouts.filter(payout => payout.status === 'PENDING').map(payout => (
        <div key={payout.id} className="flex flex-wrap items-center gap-2 border border-amber-200 bg-amber-50 rounded-xl p-2">
          <span className="flex-1">Chờ chuyển <strong>{formatVND(payout.amount)}</strong> cho <strong>{payout.shopName || payout.sellerId}</strong></span>
          <button type="button" disabled={busy} className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
            onClick={() => {
              const reference = window.prompt('Mã giao dịch chuyển khoản cho shop:');
              if (reference) void act(`/admin/payouts/${payout.id}/paid`, { bankReference: reference });
            }}>
            Đã chuyển khoản
          </button>
          <button type="button" disabled={busy} className="px-2 py-1 rounded bg-slate-200 font-bold cursor-pointer"
            onClick={() => window.confirm('Hủy lệnh chi này?') && void act(`/admin/payouts/${payout.id}/cancel`)}>
            Hủy
          </button>
        </div>
      ))}
    </div>
  );
}
