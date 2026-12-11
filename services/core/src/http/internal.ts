import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireInternalKey } from '@nextshop/platform/internal';
import type { Db } from '../data/db.ts';
import * as catalog from '../modules/catalog/repository.ts';

const searchDocumentsSchema = z.object({ ids: z.array(z.string().min(1).max(100)).max(1000).optional() });
const productsLookupSchema = z.object({ ids: z.array(z.string().min(1).max(200)).max(100) });
const shopsLookupSchema = z.object({ sellerIds: z.array(z.string().min(1).max(200)).max(500) });

/** API chỉ dành cho các service khác (cần khóa nội bộ); gateway không định tuyến /internal/* ra ngoài. */
export async function internalRoutes(app: FastifyInstance, { db, internalApiKey }: { db: Db; internalApiKey: string }) {
  app.addHook('preHandler', requireInternalKey(internalApiKey));

  // Service search lấy dữ liệu tìm kiếm mới nhất: theo id (sau sự kiện product.changed) hoặc cả danh mục (dựng lại index).
  app.post('/internal/catalog/search-documents', async request => {
    const { ids } = searchDocumentsSchema.parse(request.body ?? {});
    return { products: await catalog.searchDocuments(db, ids) };
  });

  // Sản phẩm đang bán theo id (service chat đính kèm vào tin nhắn).
  app.post('/internal/catalog/products/lookup', async request => {
    const { ids } = productsLookupSchema.parse(request.body);
    return { products: await catalog.productCards(db, ids) };
  });

  // Tên shop theo id người bán (service chat hiển thị cho quản trị viên).
  app.post('/internal/shops/lookup', async request => {
    const { sellerIds } = shopsLookupSchema.parse(request.body);
    if (!sellerIds.length) return { shops: [] };
    const { rows } = await db.query<{ seller_id: string; shop_name: string }>(
      `SELECT seller_id, shop_name FROM shops.shops WHERE seller_id = ANY($1)`, [sellerIds]);
    return { shops: rows.map(row => ({ sellerId: row.seller_id, shopName: row.shop_name })) };
  });
}
