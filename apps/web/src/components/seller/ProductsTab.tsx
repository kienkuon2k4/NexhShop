'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Pencil, PlusCircle, Search, Star, Trash2 } from 'lucide-react';
import { ContentLoading } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';
import { Modal } from '@/components/ui/Modal';
import { ProductImage } from '@/components/ui/ProductImage';
import { confirmDialog, notify } from '@/lib/notify';
import { hasPriceRange, isAvailable, isOnFlashSale } from '@/lib/product';
import type { ProductEntry, SellerCatalog } from '@/lib/use-seller-catalog';
import type { Product } from '@/types';
import { CATEGORY_LABELS } from '@/utils/catalog-filter';
import { formatVND, shorten } from '@/utils/format';
import { formatEventTime } from '@/utils/order-ops';
import { withLiveStock } from '@/utils/product-form';
import { LowStockPanel } from './LowStockPanel';
import { ProductForm } from './ProductForm';

type View = 'active' | 'pending' | 'rejected';

/** Sản phẩm của gian hàng: đang bán, chờ duyệt và bị từ chối. */
export function ProductsTab({ catalog, shopName, onAdd }: { catalog: SellerCatalog; shopName: string; onAdd: () => void }) {
  const [view, setView] = useState<View>('active');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);

  if (!catalog.ready) return catalog.error
    ? <p role="alert" className="text-rose-700 font-bold">{catalog.error.message}</p>
    : <ContentLoading label="Đang tải sản phẩm..." />;

  const { products, pending, rejected } = catalog;
  const words = query.trim().toLowerCase();
  const shown = words ? products.filter(product => product.title.toLowerCase().includes(words)) : products;
  const views: { id: View; label: string; count: number }[] = [
    { id: 'active', label: 'Đang bán', count: products.length },
    { id: 'pending', label: 'Chờ duyệt', count: pending.length },
    { id: 'rejected', label: 'Bị từ chối', count: rejected.length },
  ];

  // Sửa lại bản bị từ chối: nội dung là bản đã gửi, tồn kho là số hiện tại (nếu sản phẩm đang bán).
  const editEntry = ({ product }: ProductEntry) => {
    const live = products.find(item => item.id === product.id);
    setEditing(live ? withLiveStock(product, live) : product);
  };

  return (
    <div className="space-y-4">
      <LowStockPanel products={products} catalog={catalog} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Trạng thái sản phẩm">
          {views.map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={`rounded-lg px-3 py-2 font-bold cursor-pointer ${view === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
            >
              {label} ({count})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 flex-1 sm:flex-none">
          <label className="relative flex-1 sm:w-56">
            <span className="sr-only">Tìm sản phẩm của shop</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm theo tên sản phẩm..."
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-xl outline-none focus:border-amber-400" />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          </label>
          <button type="button" onClick={onAdd} className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer">
            <PlusCircle className="w-4 h-4" /> Thêm sản phẩm
          </button>
        </div>
      </div>

      {view === 'active' && (shown.length
        ? <ProductTable products={shown} catalog={catalog} onEdit={setEditing} />
        : <Empty>{products.length ? 'Không có sản phẩm nào khớp.' : 'Gian hàng chưa có sản phẩm nào đang bán.'}</Empty>)}
      {view === 'pending' && (pending.length
        ? <EntryList entries={pending} />
        : <Empty>Không có sản phẩm nào đang chờ duyệt.</Empty>)}
      {view === 'rejected' && (rejected.length
        ? <EntryList entries={rejected} onEdit={editEntry} />
        : <Empty>Không có sản phẩm nào bị từ chối trong 14 ngày qua.</Empty>)}

      {editing && (
        <Modal title={`Sửa: ${editing.title}`} icon={<Pencil className="w-4 h-4 text-amber-400" />} onClose={() => setEditing(null)} className="max-w-2xl">
          <ProductForm
            product={editing}
            shopName={shopName}
            save={catalog.save}
            onSaved={isPending => { setEditing(null); if (isPending) setView('pending'); else setView('active'); }}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="p-8 text-center text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">{children}</p>
);

function ProductTable({ products, catalog, onEdit }: { products: Product[]; catalog: SellerCatalog; onEdit: (product: Product) => void }) {
  const remove = async (product: Product) => {
    const ok = await confirmDialog({
      title: 'Xóa sản phẩm?', message: `"${shorten(product.title, 80)}" sẽ ngừng bán và không khôi phục được. Các đơn đã đặt không bị ảnh hưởng.`,
      confirmLabel: 'Xóa sản phẩm', cancelLabel: 'Giữ lại', danger: true,
    });
    if (!ok) return;
    try {
      await catalog.remove(product.id);
      notify.success('Đã xóa sản phẩm.');
    } catch (error) {
      notify.error(error, 'Không xóa được sản phẩm. Vui lòng thử lại.');
    }
  };

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[46rem] text-left">
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            <th className="py-2.5 px-2 font-semibold">Sản phẩm</th>
            <th className="py-2.5 px-2 font-semibold">Ngành hàng</th>
            <th className="py-2.5 px-2 font-semibold text-right">Giá bán</th>
            <th className="py-2.5 px-2 font-semibold text-right">Tồn kho</th>
            <th className="py-2.5 px-2 font-semibold text-right">Đã bán</th>
            <th className="py-2.5 px-2 font-semibold">Đánh giá</th>
            <th className="py-2.5 px-2"><span className="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {products.map(product => (
            <tr key={product.id} className="hover:bg-slate-50">
              <td className="py-2.5 px-2">
                <div className="flex items-center gap-2.5 max-w-sm">
                  <Thumbnail product={product} />
                  <div className="min-w-0">
                    <Link href={routes.product(product.slug)} className="block font-bold text-slate-900 truncate hover:underline" title={product.title}>{product.title}</Link>
                    <span className="flex flex-wrap gap-1 mt-0.5">
                      {isOnFlashSale(product) && <Badge className="bg-rose-100 text-rose-700">Flash sale {formatVND(product.flashSalePrice!)}</Badge>}
                      {product.isSponsored && <Badge className="bg-amber-100 text-amber-800">Đẩy top</Badge>}
                      {product.variants && <Badge className="bg-slate-100 text-slate-600">{product.variants.options.length} phân loại</Badge>}
                    </span>
                  </div>
                </div>
              </td>
              <td className="py-2.5 px-2 text-slate-600">{CATEGORY_LABELS[product.category]}</td>
              <td className="py-2.5 px-2 text-right font-bold text-slate-900 whitespace-nowrap">{hasPriceRange(product) && 'Từ '}{formatVND(product.price)}</td>
              <td className={`py-2.5 px-2 text-right font-bold ${isAvailable(product) ? 'text-slate-900' : 'text-rose-700'}`}>{isAvailable(product) ? product.stockQuantity : 'Hết hàng'}</td>
              <td className="py-2.5 px-2 text-right text-slate-700">{product.soldCount}</td>
              <td className="py-2.5 px-2 whitespace-nowrap">
                {product.reviewsCount > 0
                  ? <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> <strong>{product.rating}</strong> ({product.reviewsCount})</span>
                  : <span className="text-slate-400">Chưa có</span>}
              </td>
              <td className="py-2.5 px-2">
                <div className="flex items-center justify-end gap-1.5">
                  <button type="button" onClick={() => onEdit(product)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:border-amber-400 hover:bg-amber-50 font-bold cursor-pointer flex items-center gap-1">
                    <Pencil className="w-3.5 h-3.5 text-amber-600" /> Sửa
                  </button>
                  <button type="button" onClick={() => void remove(product)} aria-label={`Xóa ${product.title}`} title="Xóa sản phẩm" className="p-2 rounded-lg border border-slate-300 hover:border-rose-300 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Các bản đang chờ duyệt hoặc bị từ chối. `onEdit`: có nút sửa rồi gửi lại. */
function EntryList({ entries, onEdit }: { entries: ProductEntry[]; onEdit?: (entry: ProductEntry) => void }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
      {entries.map(entry => (
        <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex min-w-0 items-center gap-3">
            <Thumbnail product={entry.product} />
            <div className="min-w-0">
              <p className="break-words font-bold text-slate-900">{entry.product.title}</p>
              <p className="text-slate-500">
                {entry.action === 'edit' ? 'Bản chỉnh sửa' : 'Sản phẩm mới'} · {formatVND(entry.product.price)} · gửi lúc {formatEventTime(entry.submittedAt)}
              </p>
              {entry.status === 'rejected' && <p className="text-rose-700 font-semibold">Lý do từ chối: {entry.reason || 'Không nêu lý do'}</p>}
            </div>
          </div>
          {onEdit && (
            <button type="button" onClick={() => onEdit(entry)} className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer flex items-center gap-1">
              <Pencil className="w-3.5 h-3.5" /> Sửa và gửi lại
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

const Thumbnail = ({ product }: { product: Product }) => (
  <span className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0 relative">
    <ProductImage src={product.image} alt="" sizes="44px" category={product.category} />
  </span>
);

const Badge = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${className}`}>{children}</span>
);
