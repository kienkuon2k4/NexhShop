'use client';

import React, { useState } from 'react';
import { Plus, Zap } from 'lucide-react';
import type { BoostDto } from '@nextshop/contracts';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ProductImage } from '@/components/ui/ProductImage';
import { coreApi, formatDate } from '@/lib/core-api';
import { notify } from '@/lib/notify';
import { useCoreResource } from '@/lib/use-core-resource';
import type { SellerCatalog } from '@/lib/use-seller-catalog';
import type { Product } from '@/types';
import { formatVND } from '@/utils/format';
import { PanelHeader, ProductSelect } from './marketing-parts';

const NO_BOOSTS: BoostDto[] = [];
const BUDGETS = [30_000, 50_000, 100_000];

/** Đẩy top: sản phẩm mang nhãn "Tài Trợ" và đứng đầu danh sách "Nổi bật". */
export function BoostPanel({ catalog }: { catalog: SellerCatalog }) {
  const { data: boosts, ready, refresh } = useCoreResource('/seller/boosts', (data: { boosts: BoostDto[] }) => data.boosts, NO_BOOSTS);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const save = async (productId: string, budgetDaily: number, status: BoostDto['status']) => {
    await coreApi(`/seller/boosts/${encodeURIComponent(productId)}`, { method: 'PUT', body: { budgetDaily, status } });
    await Promise.allSettled([refresh(), catalog.refresh()]);
  };
  const toggle = async (boost: BoostDto) => {
    const status = boost.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setBusyId(boost.productId);
    try {
      await save(boost.productId, boost.budgetDaily, status);
      notify.success(status === 'ACTIVE' ? 'Đã bật lại đẩy top.' : 'Đã tạm dừng đẩy top.');
    } catch (error) {
      notify.error(error, 'Không đổi được trạng thái đẩy top.');
    } finally {
      setBusyId(null);
    }
  };

  if (!ready) return <ContentLoading />;
  return (
    <div className="space-y-4">
      <PanelHeader
        title="Đẩy top sản phẩm"
        text='Sản phẩm mang nhãn "Tài Trợ", đứng đầu danh sách Nổi bật ở trang chủ, ngành hàng và được ưu tiên khi kết quả tìm kiếm ngang điểm nhau.'
        action={catalog.products.length > 0 && (
          <button type="button" onClick={() => setCreating(true)} className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl cursor-pointer flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Đẩy top sản phẩm
          </button>
        )}
      />
      {boosts.length === 0 ? (
        <p className="p-8 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">Chưa có sản phẩm nào được đẩy top.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
          {boosts.map(boost => (
            <li key={boost.productId} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative">
                  <ProductImage src={boost.productImage ?? undefined} alt="" sizes="44px" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate max-w-md">{boost.productTitle}</p>
                  <p className="text-slate-500">Từ {formatDate(boost.startedAt)} · ngân sách {formatVND(boost.budgetDaily)}/ngày</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${boost.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                  {boost.status === 'ACTIVE' ? 'Đang chạy' : 'Tạm dừng'}
                </span>
                <button type="button" onClick={() => void toggle(boost)} disabled={busyId === boost.productId} className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer disabled:opacity-60">
                  {boost.status === 'ACTIVE' ? 'Tạm dừng' : 'Bật lại'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <Modal title="Đẩy top sản phẩm" icon={<Zap className="w-4 h-4 text-amber-400" />} onClose={() => setCreating(false)} className="max-w-md">
          <BoostForm products={catalog.products} save={save} onClose={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  );
}

function BoostForm({ products, save, onClose }: {
  products: Product[];
  save: (productId: string, budgetDaily: number, status: BoostDto['status']) => Promise<void>;
  onClose: () => void;
}) {
  const [productId, setProductId] = useState(products[0].id);
  const [budget, setBudget] = useState('50000');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await save(productId, Number(budget), 'ACTIVE');
      notify.success('Đã đẩy top sản phẩm.');
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không đẩy top được sản phẩm.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 text-xs">
      <ProductSelect products={products} value={productId} onChange={setProductId} />
      <Field label="Ngân sách mỗi ngày (₫)" required hint="Từ 10.000₫ đến 10.000.000₫. Bản lab chưa trừ tiền quảng cáo của shop.">
        <input type="number" inputMode="numeric" min={10_000} step={1000} value={budget} onChange={event => setBudget(event.target.value)} list="boost-budgets" className={inputClass} />
        <datalist id="boost-budgets">{BUDGETS.map(value => <option key={value} value={value} />)}</datalist>
      </Field>
      {error && <p role="alert" className="text-rose-700 font-bold">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold cursor-pointer">Hủy</button>
        <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-60">
          {saving ? 'Đang lưu...' : 'Đẩy top'}
        </button>
      </div>
    </form>
  );
}
