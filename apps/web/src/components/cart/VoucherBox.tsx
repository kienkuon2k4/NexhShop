'use client';

import React, { useState } from 'react';
import { Tag, Truck, X } from 'lucide-react';
import { formatVND } from '@/utils/format';
import { voucherBenefit } from '@/utils/voucher';
import type { VoucherState } from './use-voucher';

/** Chọn mã giảm giá; dùng ở cả giỏ hàng và bước thanh toán. */
export function VoucherBox({ voucher }: { voucher: VoucherState }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { applied, problem, pricing } = voucher;

  const apply = (code: string) => {
    const reason = voucher.apply(code);
    setError(reason);
    if (!reason) setInput('');
  };

  return (
    <section aria-label="Mã giảm giá" className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs">
      <h2 className="font-extrabold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
        <Tag className="w-4 h-4 text-amber-500" />
        <span>Mã giảm giá</span>
      </h2>

      {applied ? (
        <div className={`p-3 border rounded-xl flex items-start justify-between gap-2 ${problem ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
          <div className="min-w-0">
            <div className="font-extrabold text-slate-900">
              {applied.code}
              {!problem && <span className="text-emerald-700"> · Giảm {formatVND(pricing.discount + pricing.shippingDiscount)}</span>}
            </div>
            <div className="text-[11px] text-slate-600">{applied.title}</div>
            {problem && <div className="text-[11px] text-rose-700 font-semibold mt-0.5">{problem}</div>}
          </div>
          <button type="button" onClick={voucher.remove} className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer shrink-0" aria-label={`Bỏ mã ${applied.code}`}>
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <form className="flex gap-1.5" onSubmit={event => { event.preventDefault(); apply(input); }}>
            <input
              value={input}
              onChange={event => { setInput(event.target.value.toUpperCase()); setError(null); }}
              placeholder="Nhập mã giảm giá"
              aria-label="Nhập mã giảm giá"
              maxLength={40}
              className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-xl uppercase font-bold tracking-wider outline-none focus:border-amber-400 placeholder:normal-case placeholder:font-normal placeholder:tracking-normal"
            />
            <button type="submit" className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer shrink-0">Áp dụng</button>
          </form>
          {error && <p role="alert" className="text-rose-600 font-semibold text-[11px]">{error}</p>}
          {voucher.failed && (
            <p className="text-[11px] text-slate-500">
              Không tải được danh sách mã.{' '}
              <button type="button" onClick={voucher.reload} className="text-[#007185] font-bold hover:underline cursor-pointer">Thử lại</button>
            </p>
          )}
          {voucher.options.length > 0 && (
            <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {voucher.options.map(({ voucher: option, reason }) => (
                <li key={option.code}>
                  <button
                    type="button"
                    disabled={!!reason}
                    onClick={() => apply(option.code)}
                    title={reason ?? option.title}
                    className="w-full text-left px-2.5 py-2 border rounded-xl flex items-center gap-2 cursor-pointer transition border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:bg-slate-50 disabled:border-slate-200 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {option.discountType === 'FREESHIP' ? <Truck className="w-3.5 h-3.5 text-cyan-600 shrink-0" /> : <Tag className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                    <span className="min-w-0">
                      <span className="block font-bold text-slate-900">
                        {option.code} <span className="font-semibold text-slate-600">· {voucherBenefit(option)}</span>
                      </span>
                      <span className="block text-[10px] text-slate-500 truncate">
                        {reason ?? `Đơn từ ${formatVND(option.minOrderValue)}${option.shopName ? ` · Shop ${option.shopName}` : ''}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
