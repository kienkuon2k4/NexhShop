import type { ShippingAddress } from '@/types';
import { ADDRESS_LABEL } from '@/utils/order-labels';

/** Nhãn loại địa chỉ (nhà riêng, cơ quan...) và nhãn "Mặc định". */
export function AddressBadges({ address }: { address: Pick<ShippingAddress, 'label' | 'isDefault'> }) {
  return (
    <>
      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700 whitespace-nowrap">{ADDRESS_LABEL[address.label]}</span>
      {address.isDefault && <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-400 text-slate-950 whitespace-nowrap">Mặc định</span>}
    </>
  );
}
