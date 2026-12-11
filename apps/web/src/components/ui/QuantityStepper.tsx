'use client';

import React from 'react';
import { Minus, Plus } from 'lucide-react';

const buttonClass = 'w-8 h-8 flex items-center justify-center hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';

/** Ô chọn số lượng với nút −/+. Giá trị luôn nằm trong [1, max]. */
export function QuantityStepper({ value, max, onChange, label, disabled = false }: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const set = (next: number) => onChange(Math.min(Math.max(1, Math.floor(next) || 1), Math.max(1, max)));
  return (
    <div role="group" aria-label={label} className="inline-flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white">
      <button type="button" aria-label="Giảm số lượng" className={buttonClass} disabled={disabled || value <= 1} onClick={() => set(value - 1)}>
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={value}
        disabled={disabled}
        onChange={event => set(Number(event.target.value))}
        aria-label={label}
        className="w-10 h-8 text-center font-bold text-slate-900 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" aria-label="Tăng số lượng" className={buttonClass} disabled={disabled || value >= max} onClick={() => set(value + 1)}>
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
