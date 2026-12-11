'use client';

import type { CatalogPageDto, ModerationEntryDto, ProductDto } from '@nextshop/contracts';
import type { Product } from '@/types';
import { toModerationEntry, type ModerationEntry } from '@/utils/moderation';
import { slugOf, stockChanges, type ProductDraft } from '@/utils/product-form';
import { coreApi } from './core-api';
import { toUiProduct } from './product';
import { useCoreResource } from './use-core-resource';

export type ProductEntry = Extract<ModerationEntry, { kind: 'product' }>;

const POLL_MS = 15_000;
/** Bản bị từ chối hiện trong chừng này ngày. */
const REJECTED_MS = 14 * 86_400_000;
const NO_PRODUCTS: Product[] = [];
const NO_ENTRIES: ProductEntry[] = [];

/** Bản gửi mới nhất của từng sản phẩm, nếu đang chờ duyệt hoặc vừa bị từ chối. */
function openEntries(entries: ModerationEntry[]): ProductEntry[] {
  const latest = new Map<string, ProductEntry>();
  for (const entry of entries) {
    if (entry.kind !== 'product') continue;
    const other = latest.get(entry.product.id);
    if (!other || entry.submittedAt > other.submittedAt) latest.set(entry.product.id, entry);
  }
  return [...latest.values()].filter(entry => entry.status === 'pending'
    || (entry.status === 'rejected' && Date.now() - Date.parse(entry.decidedAt ?? entry.submittedAt) < REJECTED_MS));
}

const pathOf = (productId: string) => `/catalog/products/${encodeURIComponent(productId)}`;

/** Sản phẩm của gian hàng và các thao tác quản lý. Các hàm ném CoreApiError (message hiển thị được) khi server từ chối. */
export function useSellerCatalog(sellerId: string) {
  const catalog = useCoreResource(`/catalog/products?${new URLSearchParams({ sellerId })}`,
    (page: CatalogPageDto) => page.products.map(toUiProduct), NO_PRODUCTS, POLL_MS);
  const moderation = useCoreResource('/seller/moderation',
    (data: { entries: ModerationEntryDto[] }) => openEntries(data.entries.map(toModerationEntry)), NO_ENTRIES, POLL_MS);
  const products = catalog.data;
  const isLive = (id: string) => products.some(product => product.id === id);
  // Tải lại lỗi thì lần làm mới định kỳ sau sẽ bù, không phải lỗi của thao tác vừa làm.
  const refresh = () => Promise.allSettled([catalog.refresh(), moderation.refresh()]);

  const adjustStock = async (id: string, delta: number, variant?: string) => {
    await coreApi(`${pathOf(id)}/stock`, { method: 'POST', body: { delta, variant } });
    await refresh();
  };

  return {
    products,
    ready: catalog.ready,
    error: catalog.error,
    pending: moderation.data.filter(entry => entry.status === 'pending'),
    // Sản phẩm mới bị từ chối nhưng đã lên sàn: người bán đã sửa và đăng lại được.
    rejected: moderation.data.filter(entry => entry.status === 'rejected' && !(entry.action === 'create' && isLive(entry.product.id))),
    adjustStock,
    /**
     * Đăng sản phẩm mới với mã `newId`, hoặc lưu bản sửa của `base`. `pending`: nội dung phải chờ quản trị viên duyệt;
     * `stockError`: nội dung đã lưu nhưng chưa đổi được tồn kho.
     */
    save: async (draft: ProductDraft, base: Product | undefined, newId: string) => {
      const { stock, ...content } = draft;
      const id = base?.id ?? newId;
      const { pending } = await coreApi<{ product?: ProductDto; pending?: true }>(pathOf(id), {
        method: 'PUT',
        body: { ...(base ?? { slug: slugOf(content.title, newId.slice(-6)) }), ...content, stockQuantity: stock },
      });
      // Server chỉ nhận tồn kho kèm nội dung khi sản phẩm (hoặc phân loại) là mới; còn lại gửi phần chênh lệch. Bản sửa
      // bỏ phân loại mà còn chờ duyệt thì chưa đổi được tồn kho chung.
      const live = base && isLive(id) && !(pending && base.variants && !draft.variants);
      let stockError: string | undefined;
      for (const change of live ? stockChanges(base, draft) : []) {
        await coreApi(`${pathOf(id)}/stock`, { method: 'POST', body: change })
          .catch(error => { stockError = error instanceof Error ? error.message : 'Vui lòng thử lại.'; });
      }
      await refresh();
      return { pending: !!pending, stockError };
    },
    remove: async (id: string) => {
      await coreApi(pathOf(id), { method: 'DELETE' });
      await refresh();
    },
    setLowStockThreshold: async (id: string, threshold: number) => {
      await coreApi(`${pathOf(id)}/low-stock-threshold`, { method: 'PUT', body: { threshold } });
      await refresh();
    },
    refresh,
  };
}

export type SellerCatalog = ReturnType<typeof useSellerCatalog>;
