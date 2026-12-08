import { internalApi, PRODUCT_CHANGED, productChangedPayloadSchema, type SearchProductDto } from '@nextshop/contracts';
import { callInternal, type InternalClient } from '@nextshop/platform/internal';
import type { EventHandler } from '@nextshop/platform/messaging';
import { toDocument } from '../domain/documents.ts';
import type { Meili } from '../clients/meili.ts';

/** Nguồn dữ liệu tìm kiếm: API nội bộ của core. ids không có: cả danh mục. */
export type CatalogSource = (ids?: string[]) => Promise<SearchProductDto[]>;

export const httpCatalogSource = (call: InternalClient): CatalogSource => async ids => {
  const { products } = await callInternal(call, internalApi.catalogSearchDocuments, { body: { ids } });
  return products;
};

/** Cập nhật index theo bản mới nhất trong core; id core không trả về là sản phẩm đã xóa. */
export async function syncProducts(meili: Meili, catalog: CatalogSource, ids: string[]) {
  const products = await catalog(ids);
  const found = new Set(products.map(product => product.id));
  await meili.upsert(products.map(toDocument));
  await meili.remove(ids.filter(id => !found.has(id)));
}

/** Dựng lại toàn bộ index từ danh mục của core. Trả về số sản phẩm. */
export async function reindexAll(meili: Meili, catalog: CatalogSource) {
  const products = await catalog();
  await meili.replaceAll(products.map(toDocument));
  return products.length;
}

/**
 * Sự kiện chỉ mang id nên nhận trùng hay lệch thứ tự đều cho cùng kết quả (bản mới nhất).
 * Core hoặc Meilisearch tạm gián đoạn: lỗi 503 được consumer thử lại, không vào DLQ.
 */
export function indexerHandlers(meili: Meili, catalog: CatalogSource): Record<string, EventHandler> {
  return {
    [PRODUCT_CHANGED]: async event => {
      const { productIds } = productChangedPayloadSchema.parse(event.payload);
      await syncProducts(meili, catalog, [...new Set(productIds)]);
    },
  };
}
