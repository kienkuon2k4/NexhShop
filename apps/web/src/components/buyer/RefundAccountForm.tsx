'use client';

import React, { useState } from 'react';
import { Landmark } from 'lucide-react';
import { BANKS, refundAccountSchema, type RefundAccountDto } from '@nextshop/contracts';
import { Field, inputClass } from '@/components/ui/Field';
import { coreApi } from '@/lib/core-api';
import { confirmDialog, notify } from '@/lib/notify';
import { useRefundAccount } from '@/lib/use-refund-account';
import { formatVND } from '@/utils/format';

const PATH = '/payments/refund-account';
const EMPTY = { bankBin: '', accountNumber: '', accountName: '' };

/** Tài khoản ngân hàng nhận tiền hoàn của người mua. */
export function RefundAccountForm() {
  const { data: { account, waiting }, ready, error: loadError, refresh } = useRefundAccount();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const owed = waiting.reduce((sum, item) => sum + item.amount, 0);

  const change = (field: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm(current => ({ ...current, [field]: event.target.value }));
    setError(null);
  };
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      await refresh().catch(() => {});
      setEditing(false);
      setForm(EMPTY);
      notify.success(done);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = refundAccountSchema.safeParse(form);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    await run(() => coreApi<RefundAccountDto>(PATH, { method: 'PUT', body: parsed.data }),
      owed ? `Đã lưu. ${formatVND(owed)} sẽ được hoàn về tài khoản này.` : 'Đã lưu tài khoản nhận hoàn.');
  };
  const remove = async () => {
    if (!await confirmDialog({ title: 'Xóa tài khoản nhận hoàn?', message: 'Lần hoàn tiền sau bạn sẽ phải thêm lại.', confirmLabel: 'Xóa', cancelLabel: 'Giữ lại', danger: true })) return;
    await run(() => coreApi(PATH, { method: 'DELETE' }), 'Đã xóa tài khoản nhận hoàn.');
  };

  return (
    <section aria-label="Tài khoản nhận tiền hoàn" className="space-y-4 pt-5 border-t border-slate-100">
      <div>
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5"><Landmark className="w-4 h-4 text-amber-600" /> Tài khoản nhận tiền hoàn</h3>
        <p className="text-slate-500 mt-0.5">Dùng khi hoàn đơn trả tiền mặt. Đơn VietQR và thẻ được hoàn về nơi bạn đã thanh toán.</p>
      </div>
      {owed > 0 && <p role="status" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold">{formatVND(owed)} đang chờ hoàn cho bạn. Thêm tài khoản để nhận.</p>}
      {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</p>}
      {!ready ? <p className={loadError ? 'text-rose-700 font-bold' : 'text-slate-500'}>{loadError?.message ?? 'Đang tải...'}</p>
        : account && !editing ? (
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-slate-200">
            <span className="flex-1 min-w-48">
              <strong className="block text-slate-900">{account.bankName} {account.accountNumber}</strong>
              <span className="text-slate-600">{account.accountName}</span>
            </span>
            <button type="button" disabled={busy} onClick={() => setEditing(true)} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer">Đổi</button>
            <button type="button" disabled={busy} onClick={() => void remove()} className="px-3 py-1.5 rounded-lg border border-rose-300 hover:bg-rose-50 text-rose-700 font-bold cursor-pointer">Xóa</button>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ngân hàng" required>
                <select value={form.bankBin} onChange={change('bankBin')} disabled={busy} className={inputClass}>
                  <option value="">Chọn ngân hàng</option>
                  {BANKS.map(bank => <option key={bank.bin} value={bank.bin}>{bank.name}</option>)}
                </select>
              </Field>
              <Field label="Số tài khoản" required>
                <input inputMode="numeric" autoComplete="off" value={form.accountNumber} onChange={change('accountNumber')} disabled={busy} className={inputClass} />
              </Field>
              <Field label="Chủ tài khoản" required className="sm:col-span-2">
                <input autoComplete="name" value={form.accountName} onChange={change('accountName')} disabled={busy} placeholder="NGUYEN VAN A" className={inputClass} />
              </Field>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50">{busy ? 'Đang lưu...' : 'Lưu tài khoản'}</button>
              {account && <button type="button" disabled={busy} onClick={() => { setEditing(false); setError(null); }} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer hover:bg-slate-50">Thôi</button>}
            </div>
          </form>
        )}
    </section>
  );
}
