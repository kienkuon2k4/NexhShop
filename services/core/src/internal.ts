import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireInternalKey } from '@nextshop/platform/internal';
import type { Db } from './db.ts';
import * as catalog from './modules/catalog/repository.ts';

const searchDocumentsSchema = z.object({ ids: z.array(z.string().min(1).max(100)).max(1000).optional() });

/** API chỉ dành cho các service khác (cần khóa nội bộ); gateway không định tuyến /internal/* ra ngoài. */
export async function internalRoutes(app: FastifyInstance, { db, internalApiKey }: { db: Db; internalApiKey: string }) {
  app.addHook('preHandler', requireInternalKey(internalApiKey));

  // Service search lấy dữ liệu tìm kiếm mới nhất: theo id (sau sự kiện product.changed) hoặc cả danh mục (dựng lại index).
  app.post('/internal/catalog/search-documents', async request => {
    const { ids } = searchDocumentsSchema.parse(request.body ?? {});
    return { products: await catalog.searchDocuments(db, ids) };
  });
}
