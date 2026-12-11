'use client';

import React, { useState } from 'react';
import { Flame, Plus } from 'lucide-react';
import { FLASH_SALE_SLOTS, flashSalePrice, type FlashSaleRequestDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ProductImage } from '@/components/ui/ProductImage';
import { coreApi, formatDate } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import type { Product } from '@/types';
import { FLASH_SALE_STATUS } from '@/utils/flash-sale-status';
import { formatVND } from '@/utils/format';
import { PanelHeader, ProductSelect } from './marketing-parts';

const NO_REQUESTS: FlashSaleRequestDto[] = [];

/** Đăng ký flash sale cho sản phẩm của shop; quản trị viên duyệt thì sản phẩm chạy giá flash sale. */
export function FlashSalePanel({ catalog }: { catalog: SellerCatalog }) {
  const { data: requests, ready, refresh } = useCoreResource('/seller/flash-sales',
    (data: { flashSales: FlashSaleRequestDto[] }) => data.flashSales, NO_REQUESTS);
  const [creating, setCreating] = useState(false);

  if (!ready) return <ContentLoading />;
  return (
    <div className="space-y-4">
      <PanelHeader
        title="Flash sale"
        text="Quản trị viên duyệt xong, sản phẩm bán theo giá flash sale cho đến khi hết số suất đã cam kết hoặc được dừng lại."
        action={catalog.products.length > 0 && (
          <button type="button" onClick={() => setCreating(true)} className="px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Đăng ký flash sale
          </button>
        )}
      />
      {requests.length === 0 ? (
        <p className="p-8 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">Shop chưa đăng ký flash sale nào.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
          {requests.map(request => (
            <li key={request.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative">
                  <ProductImage src={request.productImage ?? undefined} alt="" sizes="44px" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate max-w-md">{request.productTitle}</p>
                  <p className="text-slate-500">{request.slotName} · đăng ký {formatDate(request.createdAt)}</p>
                  {request.status === 'REJECTED' && <p className="text-rose-700 font-semibold">Lý do: {request.rejectReason || 'Không nêu lý do'}</p>}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="font-black text-rose-700">{formatVND(request.flashPrice)} <span className="text-slate-500 font-bold">(-{request.discountPercent}%)</span></p>
                  <p className="text-slate-500">Đã bán {request.soldCount}/{request.quantityCommitted} suất</p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] whitespace-nowrap ${FLASH_SALE_STATUS[request.status].className}`}>{FLASH_SALE_STATUS[request.status].label}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <Modal title="Đăng ký flash sale" icon={<Flame className="w-4 h-4 text-rose-400" />} onClose={() => setCreating(false)} className="max-w-md">
          <FlashSaleForm products={catalog.products} onCreated={() => { setCreating(false); void refresh().catch(() => {}); }} onClose={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  );
}

function FlashSaleForm({ products, onCreated, onClose }: { products: Product[]; onCreated: () => void; onClose: () => void }) {
  const [productId, setProductId] = useState(products[0].id);
  const [slotName, setSlotName] = useState<string>(FLASH_SALE_SLOTS[0]);
  const [discount, setDiscount] = useState('20');
  const [quantity, setQuantity] = useState('20');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const product = products.find(item => item.id === productId);
  const percent = Number(discount);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await coreApi('/seller/flash-sales', {
        method: 'POST', body: { productId, slotName, discountPercent: percent, quantityCommitted: Number(quantity) },
      });
      notify.success('Đã gửi đăng ký flash sale, chờ quản trị viên duyệt.');
      onCreated();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đăng ký được flash sale.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 text-xs">
      <ProductSelect products={products} value={productId} onChange={setProductId} />
      <Field label="Chương trình" required hint="Tên chương trình hiện trên trang sản phẩm.">
        <select value={slotName} onChange={event => setSlotName(event.target.value)} className={inputClass}>
          {FLASH_SALE_SLOTS.map(slot => <option key={slot} value={slot}>{slot}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mức giảm (%)" required hint="Từ 5% đến 90%.">
          <input type="number" inputMode="numeric" min={5} max={90} value={discount} onChange={event => setDiscount(event.target.value)} className={inputClass} />
        </Field>
        <Field label="Số suất" required hint={product && `Tồn kho: ${product.stockQuantity ?? 0}`}>
          <input type="number" inputMode="numeric" min={1} value={quantity} onChange={event => setQuantity(event.target.value)} className={inputClass} />
        </Field>
      </div>
      {product && percent >= 5 && percent <= 90 && (
        <p className="p-3 rounded-xl bg-rose-50 border border-rose-200">
          Giá flash sale: <strong className="text-rose-700 text-sm">{formatVND(flashSalePrice(product.price, percent))}</strong>{' '}
          <span className="text-slate-500 line-through">{formatVND(product.price)}</span>
          {product.variants && <span className="block text-slate-600 mt-0.5">Các phân loại giá khác được giảm cùng tỉ lệ.</span>}
        </p>
      )}
      {error && <p role="alert" className="text-rose-700 font-bold">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer">Hủy</button>
        <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-60">
          {saving ? 'Đang gửi...' : 'Gửi đăng ký'}
        </button>
      </div>
    </form>
  );
}
