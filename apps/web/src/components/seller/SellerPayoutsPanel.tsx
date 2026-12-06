'use client';

import { useEffect, useState } from 'react';
import type { LedgerEntryDto, LedgerKind, PayoutDto, SellerBalanceDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { formatVND } from '@/utils/format';

type Statement = { balance: SellerBalanceDto; entries: LedgerEntryDto[]; payouts: PayoutDto[] };

const KIND_LABELS: Record<LedgerKind, string> = {
  SALE: 'Doanh thu đơn',
  COMMISSION: 'Phí sàn',
  REFUND: 'Hoàn tiền trả hàng',
  COMMISSION_REFUND: 'Hoàn phí sàn',
};

const PAYOUT_LABELS: Record<PayoutDto['status'], string> = { PENDING: 'Chờ chuyển khoản', PAID: 'Đã chuyển', CANCELLED: 'Đã hủy' };

/** Doanh thu và quyết toán của shop (service payment): số dư, các khoản gần đây, lệnh chi. */
export default function SellerPayoutsPanel() {
  const [statement, setStatement] = useState<Statement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    coreApi<Statement>('/seller/payouts')
      .then(data => { if (!stopped) setStatement(data); })
      .catch(caught => { if (!stopped) setError(caught instanceof Error ? caught.message : 'Không tải được số dư.'); });
    return () => { stopped = true; };
  }, []);

  if (error) return <p className="text-xs text-rose-700 font-bold">{error}</p>;
  if (!statement) return <p className="text-xs text-slate-500">Đang tải số dư...</p>;
  const { balance, entries, payouts } = statement;
  const tiles = [
    { label: 'Rút được', value: balance.available, cls: 'text-emerald-700' },
    { label: 'Chờ hết hạn trả hàng', value: balance.pending, cls: 'text-amber-700' },
    { label: 'Đang chuyển khoản', value: balance.inPayout, cls: 'text-sky-700' },
    { label: 'Đã nhận', value: balance.paidOut, cls: 'text-slate-900' },
  ];
  return (
    <div className="space-y-3 text-xs">
      <div>
        <h2 className="font-bold text-base text-slate-900">Doanh thu &amp; quyết toán</h2>
        <p className="text-slate-500 text-[11px]">
          Đơn giao thành công được cộng tiền đơn và trừ phí sàn; tiền rút được sau thời hạn trả hàng. Sàn chuyển khoản theo lệnh chi.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {tiles.map(tile => (
          <div key={tile.label} className="border border-slate-200 rounded-xl p-3">
            <div className="text-slate-500">{tile.label}</div>
            <div className={`font-black text-sm ${tile.cls}`}>{formatVND(tile.value)}</div>
          </div>
        ))}
      </div>
      {entries.length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-60 overflow-y-auto">
          {entries.map(entry => (
            <li key={entry.id} className="px-3 py-2 flex justify-between gap-2">
              <span>{KIND_LABELS[entry.kind]} · #{entry.orderNumber}</span>
              <span className={`font-bold ${entry.amount < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {entry.amount > 0 ? '+' : ''}{formatVND(entry.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {payouts.length > 0 && (
        <ul className="space-y-1">
          {payouts.map(payout => (
            <li key={payout.id} className="flex justify-between">
              <span>Lệnh chi {new Date(payout.createdAt).toLocaleDateString('vi-VN')} · {PAYOUT_LABELS[payout.status]}
                {payout.bankReference && <span className="font-mono"> · GD {payout.bankReference}</span>}</span>
              <strong>{formatVND(payout.amount)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
