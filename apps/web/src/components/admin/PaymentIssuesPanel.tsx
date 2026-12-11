'use client';

import React, { useState } from 'react';
import type { PaymentIssueDto, RefundDto, RefundState } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { confirmDialog, notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import { formatVND } from '@/utils/format';
import { formatEventTime } from '@/utils/order-ops';

type Payments = { issues: PaymentIssueDto[]; refunded: RefundDto[] };

const NOTHING: Payments = { issues: [], refunded: [] };
const KIND_LABELS: Record<PaymentIssueDto['kind'], { label: string; cls: string }> = {
  UNMATCHED: { label: 'Không khớp đơn', cls: 'bg-slate-200 text-slate-800' },
  UNDERPAID: { label: 'Chuyển thiếu', cls: 'bg-amber-100 text-amber-900' },
  OVERPAID: { label: 'Chuyển thừa', cls: 'bg-sky-100 text-sky-900' },
  LATE: { label: 'Chuyển muộn', cls: 'bg-orange-100 text-orange-900' },
  REFUND_REQUIRED: { label: 'Cần hoàn tiền', cls: 'bg-rose-100 text-rose-800' },
};

const REFUND_STATES: Partial<Record<RefundState, string>> = {
  QUEUED: 'Hệ thống đang tự hoàn',
  SENDING: 'Hệ thống đang tự hoàn',
  NEEDS_ACCOUNT: 'Chờ người mua thêm tài khoản ngân hàng',
};
/** Đang tự hoàn: hoàn tay thêm sẽ thành hoàn hai lần. */
const isAutomatic = ({ refund }: PaymentIssueDto) => refund?.state === 'QUEUED' || refund?.state === 'SENDING';

/**
 * Đối soát (service payment): tiền về không khớp đơn nào, chuyển thiếu/thừa, tiền về khi đơn đã hủy, và đơn đã thanh toán
 * bị hủy hoặc trả hàng cần hoàn tiền. Khoản hoàn được hệ thống tự hoàn khi có thể, còn lại quản trị viên hoàn tay.
 * Quản trị viên xử lý bên ngoài (hoàn tiền, liên hệ người chuyển) rồi đánh dấu đã xử lý.
 */
export function PaymentIssuesPanel() {
  const { data: { issues, refunded }, ready, error, refresh } = useCoreResource('/admin/payments/issues', (data: Payments) => data, NOTHING, 10_000);
  const [resolving, setResolving] = useState<string | null>(null);

  const resolve = async (issue: PaymentIssueDto) => {
    if (!await confirmDialog({
      title: 'Đánh dấu đã xử lý?', message: issue.id.startsWith('refund:')
        ? `Bạn đã chuyển trả ${formatVND(issue.amount)} cho người mua. Người mua sẽ nhận thông báo đã hoàn tiền.`
        : `Khoản ${formatVND(issue.amount)} đã được hoàn tiền hoặc đối chiếu xong.`,
      confirmLabel: 'Đã xử lý', cancelLabel: 'Chưa',
    })) return;
    setResolving(issue.id);
    try {
      await coreApi(`/admin/payments/issues/${encodeURIComponent(issue.id)}/resolve`, { method: 'POST' });
      await refresh().catch(() => {});
    } catch (failure) {
      notify.error(failure, 'Không cập nhật được.');
    } finally {
      setResolving(null);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="font-black text-sm">Đối soát và hoàn tiền</h2>
      {!ready ? <p className={error ? 'text-rose-700 font-bold' : 'text-slate-500'}>{error?.message ?? 'Đang tải...'}</p>
        : issues.length === 0 ? <p className="text-emerald-700 font-bold">Không có khoản nào cần xử lý.</p> : (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {issues.map(issue => (
              <li key={issue.id} className="p-3 flex flex-wrap items-center gap-3">
                <span className={`px-2 py-0.5 rounded font-bold ${KIND_LABELS[issue.kind].cls}`}>{KIND_LABELS[issue.kind].label}</span>
                <strong>{formatVND(issue.amount)}</strong>
                <span className="flex-1 min-w-48 text-slate-700">
                  {issue.description}
                  {issue.reference && <span className="font-mono text-slate-500"> · GD {issue.reference}</span>}
                  <span className="text-slate-500"> · {formatEventTime(issue.occurredAt)}</span>
                  {issue.refund && (
                    <span className="block mt-1 space-y-0.5">
                      {REFUND_STATES[issue.refund.state] && <span className="block font-bold text-sky-800">{REFUND_STATES[issue.refund.state]}</span>}
                      {issue.refund.account && <span className="block">Chuyển tới: <strong>{issue.refund.account.bankName} {issue.refund.account.accountNumber}</strong> {issue.refund.account.accountName}</span>}
                      {issue.refund.error && <span className="block text-rose-700">{issue.refund.error}</span>}
                    </span>
                  )}
                </span>
                {!isAutomatic(issue) && <button type="button" disabled={resolving === issue.id} onClick={() => void resolve(issue)} className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60">Đã xử lý</button>}
              </li>
            ))}
          </ul>
        )}
      {refunded.length > 0 && (
        <details className="border border-slate-200 rounded-xl p-3">
          <summary className="font-bold cursor-pointer">Đã hoàn gần đây</summary>
          <ul className="mt-2 divide-y divide-slate-100">
            {refunded.map(refund => (
              <li key={refund.id} className="py-2 flex flex-wrap gap-x-3 gap-y-1">
                <strong>{formatVND(refund.amount)}</strong>
                <span>Đơn {refund.orderNumber}</span>
                <span className="text-slate-600">{refund.automatic ? `Tự động · GD ${refund.reference}` : 'Hoàn tay'}</span>
                <span className="text-slate-500">{formatEventTime(refund.refundedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
