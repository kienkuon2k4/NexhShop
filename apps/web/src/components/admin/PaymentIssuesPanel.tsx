'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PaymentIssueDto } from '@nextshop/contracts';
import { coreApi } from '@/lib/core-api';
import { formatVND } from '@/utils/format';

const KIND_LABELS: Record<PaymentIssueDto['kind'], { label: string; cls: string }> = {
  UNMATCHED: { label: 'Không khớp đơn', cls: 'bg-slate-200 text-slate-800' },
  UNDERPAID: { label: 'Chuyển thiếu', cls: 'bg-amber-100 text-amber-900' },
  OVERPAID: { label: 'Chuyển thừa', cls: 'bg-sky-100 text-sky-900' },
  LATE: { label: 'Chuyển muộn', cls: 'bg-orange-100 text-orange-900' },
  REFUND_REQUIRED: { label: 'Cần hoàn tiền', cls: 'bg-rose-100 text-rose-800' },
};

/**
 * Đối soát chuyển khoản (service payment): tiền về không khớp đơn nào, chuyển thiếu/thừa, tiền về khi đơn đã hủy.
 * Quản trị viên xử lý bên ngoài (hoàn tiền, liên hệ người chuyển) rồi đánh dấu đã xử lý.
 */
export default function PaymentIssuesPanel() {
  const [issues, setIssues] = useState<PaymentIssueDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setIssues((await coreApi<{ issues: PaymentIssueDto[] }>('/admin/payments/issues')).issues);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tải được dữ liệu đối soát.');
    }
  }, []);

  useEffect(() => {
    // Tải lần đầu khi mở tab (dữ liệu từ service payment, không có sẵn trong state của trang).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const resolve = async (issue: PaymentIssueDto) => {
    if (!window.confirm('Đánh dấu khoản này đã xử lý (đã hoàn tiền / đã đối chiếu)?')) return;
    setResolving(issue.id);
    try {
      setIssues((await coreApi<{ issues: PaymentIssueDto[] }>(
        `/admin/payments/issues/${encodeURIComponent(issue.id)}/resolve`, { method: 'POST' })).issues);
    } catch (caught) {
      alert(caught instanceof Error ? caught.message : 'Không cập nhật được.');
    } finally {
      setResolving(null);
    }
  };

  return (
    <div className="p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-slate-900 text-sm">Đối soát chuyển khoản VietQR</h3>
        <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-lg bg-slate-100 font-bold cursor-pointer">
          Tải lại
        </button>
      </div>
      {error && <p className="text-rose-700 font-bold">{error}</p>}
      {issues === null ? (
        !error && <p className="text-slate-500">Đang tải...</p>
      ) : issues.length === 0 ? (
        <p className="text-emerald-700 font-bold">✓ Không có khoản nào cần xử lý.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
          {issues.map(issue => (
            <li key={issue.id} className="p-3 flex flex-wrap items-center gap-3">
              <span className={`px-2 py-0.5 rounded font-black ${KIND_LABELS[issue.kind].cls}`}>{KIND_LABELS[issue.kind].label}</span>
              <span className="font-black text-rose-700">{formatVND(issue.amount)}</span>
              <span className="flex-1 min-w-48 text-slate-700">
                {issue.description}
                {issue.reference && <span className="font-mono text-slate-500"> · GD {issue.reference}</span>}
                <span className="text-slate-400"> · {new Date(issue.occurredAt).toLocaleString('vi-VN')}</span>
              </span>
              <button
                type="button"
                disabled={resolving === issue.id}
                onClick={() => resolve(issue)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                Đã xử lý
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
