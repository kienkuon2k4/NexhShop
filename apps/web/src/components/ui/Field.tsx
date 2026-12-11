import React from 'react';

/** Kiểu chung của ô nhập trong các form quản lý. */
export const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-medium outline-none focus:border-amber-400 disabled:bg-slate-100 disabled:text-slate-500';

/** Nhãn + ô nhập + gợi ý của một trường trong form. */
export function Field({ label, hint, required = false, className = '', children }: {
  label: string;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="block font-bold text-slate-700 mb-1">{label}{required && <span className="text-rose-500"> *</span>}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}
