'use client';

import React, { useState } from 'react';
import { MapPin, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { AddressBadges } from '@/components/address/AddressBadges';
import { AddressForm } from '@/components/address/AddressForm';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { confirmDialog, notify } from '@/lib/notify';
import type { ShippingAddress } from '@/types';
import { formatAddress } from '@/utils/order-labels';

export function AddressesTab() {
  const { addresses, deleteShippingAddress, setDefaultAddress } = useAuth();
  // undefined: không mở form; 'new': thêm mới; còn lại là địa chỉ đang sửa.
  const [editing, setEditing] = useState<ShippingAddress | 'new' | undefined>(undefined);

  const remove = async (address: ShippingAddress) => {
    const ok = await confirmDialog({
      title: 'Xóa địa chỉ này?', message: `${address.receiverName}\n${formatAddress(address)}`, confirmLabel: 'Xóa', cancelLabel: 'Giữ lại', danger: true,
    });
    if (!ok) return;
    try {
      await deleteShippingAddress(address.id);
      notify.success('Đã xóa địa chỉ.');
    } catch (error) {
      notify.error(error, 'Không xóa được địa chỉ. Vui lòng thử lại.');
    }
  };
  const makeDefault = (address: ShippingAddress) => setDefaultAddress(address.id)
    .catch(error => notify.error(error, 'Không đặt được địa chỉ mặc định.'));

  return (
    <section aria-label="Sổ địa chỉ" className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2"><MapPin className="w-5 h-5 text-emerald-600" /> Sổ địa chỉ nhận hàng</h2>
          <p className="text-slate-500 mt-0.5">Địa chỉ mặc định được chọn sẵn khi bạn đặt hàng.</p>
        </div>
        <button type="button" onClick={() => setEditing('new')} className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-sm">
          <Plus className="w-4 h-4 stroke-[3]" /> Thêm địa chỉ
        </button>
      </div>

      {!addresses.length && (
        <p className="bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-slate-500">Bạn chưa lưu địa chỉ nào.</p>
      )}
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {addresses.map(address => (
          <li key={address.id} className={`bg-white p-5 rounded-2xl border shadow-sm flex flex-col justify-between gap-4 ${address.isDefault ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-slate-200'}`}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5"><AddressBadges address={address} /></span>
                <span className="flex items-center gap-1">
                  <button type="button" onClick={() => setEditing(address)} aria-label={`Sửa địa chỉ của ${address.receiverName}`} className="p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => remove(address)} aria-label={`Xóa địa chỉ của ${address.receiverName}`} className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </span>
              </div>
              <p className="font-extrabold text-slate-900 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                {address.receiverName}
                <span className="font-bold text-slate-600 text-xs flex items-center gap-1"><Phone className="w-3 h-3 text-slate-400" /> {address.phone}</span>
              </p>
              <p className="text-slate-600 leading-relaxed">{formatAddress(address)}</p>
            </div>
            {!address.isDefault && (
              <button type="button" onClick={() => makeDefault(address)} className="self-start text-amber-700 font-bold hover:underline cursor-pointer">
                Đặt làm mặc định
              </button>
            )}
          </li>
        ))}
      </ul>

      {editing && (
        <Modal
          title={editing === 'new' ? 'Thêm địa chỉ nhận hàng' : 'Sửa địa chỉ nhận hàng'}
          icon={<MapPin className="w-4 h-4 text-amber-400" />}
          onClose={() => setEditing(undefined)}
        >
          <AddressForm
            address={editing === 'new' ? undefined : editing}
            onSaved={() => { setEditing(undefined); notify.success('Đã lưu địa chỉ.'); }}
            onCancel={() => setEditing(undefined)}
          />
        </Modal>
      )}
    </section>
  );
}
