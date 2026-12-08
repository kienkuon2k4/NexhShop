// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { setTimeout as delay } from 'node:timers/promises';
import { createInternalClient } from '@nextshop/platform/internal';
import { Broker, EventConsumer } from '@nextshop/platform/messaging';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { httpCatalogSource, indexerHandlers, reindexAll } from './events/indexer.ts';
import { Meili } from './clients/meili.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
const meili = new Meili({ url: config.meiliUrl, key: config.meiliKey, index: config.index });
const catalog = httpCatalogSource(createInternalClient({
  name: 'cửa hàng', baseUrl: config.coreUrl, key: config.internalApiKey, timeoutMs: 15_000,
}));
const app = await buildApp({ config, meili });

// Không có database: index đúng nhờ sự kiện chỉ mang id (xem events/indexer.ts).
const broker = new Broker(config.rabbitmqUrl, app.log).start();
await new EventConsumer({ db: null, broker, queue: 'search', handlers: indexerHandlers(meili, catalog), log: app.log }).start();

await app.listen({ host: config.host, port: config.port });

// Index trống (lần đầu chạy, Meilisearch mất dữ liệu): dựng lại từ danh mục của core, thử lại tới khi được.
let closing = false;
void (async () => {
  for (let attempt = 1; !closing; attempt += 1) {
    try {
      if (await meili.count() === 0) app.log.info(`Index trống: đã nạp ${await reindexAll(meili, catalog)} sản phẩm từ core`);
      return;
    } catch (error) {
      if (attempt === 1 || attempt % 10 === 0) app.log.warn({ err: error }, 'Chưa kiểm tra/dựng được index, đang thử lại');
      await delay(Math.min(1000 * attempt, 10_000));
    }
  }
})();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await broker.close();
    process.exit(0);
  });
}
