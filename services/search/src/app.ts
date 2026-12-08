import { searchQuerySchema, type SearchResultDto } from '@nextshop/contracts';
import { createServiceApp } from '@nextshop/platform/service';
import type { Config } from './config.ts';
import { normalizeVietnamese } from './domain/documents.ts';
import type { Meili } from './clients/meili.ts';

export type AppDeps = { config: Config; meili: Meili };

const SORTS = {
  relevance: undefined,
  price_asc: ['price:asc'],
  price_desc: ['price:desc'],
  rating: ['rating:desc'],
} as const;

const CATEGORY = /^[a-z0-9_-]+$/;

/**
 * Service search: tìm sản phẩm bằng Meilisearch (có dấu hay không dấu, gõ sai chính tả nhẹ đều ra).
 * Chỉ trả id theo thứ tự liên quan; dữ liệu hiển thị (giá, tồn kho mới nhất) vẫn lấy từ danh mục của core.
 * Tìm kiếm công khai, không cần đăng nhập.
 */
export async function buildApp({ config, meili }: AppDeps) {
  const app = createServiceApp({ name: 'search', env: config.env, logLevel: config.logLevel, bodyLimit: 16 * 1024 });

  app.get('/health', async (_request, reply) => {
    const up = await meili.healthy();
    return reply.status(up ? 200 : 503).send({ status: up ? 'ok' : 'degraded', meilisearch: up ? 'up' : 'down' });
  });

  app.get('/search', async (request): Promise<SearchResultDto> => {
    const query = searchQuerySchema.parse(request.query);
    const filter: string[] = [];
    if (query.category && CATEGORY.test(query.category)) filter.push(`category = "${query.category}"`);
    if (query.minPrice !== undefined) filter.push(`price >= ${query.minPrice}`);
    if (query.maxPrice !== undefined) filter.push(`price <= ${query.maxPrice}`);
    const result = await meili.search({
      q: normalizeVietnamese(query.q),
      filter,
      sort: SORTS[query.sort] ? [...SORTS[query.sort]!] : undefined,
      limit: query.limit,
      offset: query.offset,
    });
    return { query: query.q, ...result };
  });

  return app;
}
