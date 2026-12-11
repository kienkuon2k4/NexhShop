import React from 'react';

/** Một lựa chọn dạng thẻ (địa chỉ, cách giao, cách thanh toán). */
export function RadioCard({ name, checked, onSelect, children }: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition ${
      checked ? 'border-amber-400 bg-amber-50/50 ring-2 ring-amber-400/20' : 'border-slate-200 hover:border-slate-300 bg-white'
    }`}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="w-4 h-4 mt-0.5 accent-amber-500 cursor-pointer shrink-0" />
      <span className="flex-1 min-w-0 block">{children}</span>
    </label>
  );
}
