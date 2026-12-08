// Dựng lại toàn bộ index tìm kiếm từ danh mục của core (sau khi đổi cấu hình index, hoặc nghi index lệch).
// Tìm kiếm vẫn chạy trong lúc dựng: dữ liệu nạp vào index tạm rồi mới hoán đổi.
//   npm run reindex -w @nextshop/search
//   docker compose exec search node src/scripts/reindex.ts
import { createInternalClient } from '@nextshop/platform/internal';
import { loadConfig } from '../config.ts';
import { httpCatalogSource, reindexAll } from '../events/indexer.ts';
import { Meili } from '../clients/meili.ts';

const config = loadConfig();
const meili = new Meili({ url: config.meiliUrl, key: config.meiliKey, index: config.index });
const catalog = httpCatalogSource(createInternalClient({
  name: 'cửa hàng', baseUrl: config.coreUrl, key: config.internalApiKey, timeoutMs: 30_000,
}));
console.log(`Đã dựng lại index "${config.index}": ${await reindexAll(meili, catalog)} sản phẩm.`);
