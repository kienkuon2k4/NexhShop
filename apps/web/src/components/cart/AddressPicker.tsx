'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { AddressBadges } from '@/components/address/AddressBadges';
import { AddressForm } from '@/components/address/AddressForm';
import { useAuth } from '@/context/AuthContext';
import { formatAddress } from '@/utils/order-labels';
import { RadioCard } from './RadioCard';

/** Chọn địa chỉ nhận hàng trong sổ địa chỉ, hoặc thêm địa chỉ mới vào sổ. */
export function AddressPicker({ selectedId, onSelect }: { selectedId: string | undefined; onSelect: (id: string) => void }) {
  const { addresses } = useAuth();
  const [adding, setAdding] = useState(false);

  if (adding || !addresses.length) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
        <p className="font-extrabold text-slate-900">{addresses.length ? 'Địa chỉ nhận hàng mới' : 'Bạn chưa có địa chỉ nhận hàng. Hãy thêm địa chỉ đầu tiên:'}</p>
        <AddressForm
          onSaved={address => {
            onSelect(address.id);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {addresses.map(address => (
        <RadioCard key={address.id} name="address" checked={address.id === selectedId} onSelect={() => onSelect(address.id)}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-extrabold text-slate-950 text-sm">{address.receiverName}</span>
            <span className="font-bold text-slate-700">{address.phone}</span>
            <AddressBadges address={address} />
          </span>
          <span className="block text-slate-600 mt-1">{formatAddress(address)}</span>
        </RadioCard>
      ))}
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold rounded-xl flex items-center gap-1 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5 stroke-[3]" /> Thêm địa chỉ mới
      </button>
    </div>
  );
}
