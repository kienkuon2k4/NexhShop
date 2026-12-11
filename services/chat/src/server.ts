// Tracing phải nạp trước mọi module khác (gắn instrumentation trước khi Fastify, pg được nạp).
import '@nextshop/platform/tracing';
import { createDb, ensureDatabase } from '@nextshop/platform/db';
import { createInternalClient } from '@nextshop/platform/internal';
import { metricsPortFromEnv, startMetricsServer } from '@nextshop/platform/metrics';
import { PgListener } from '@nextshop/platform/pg-listener';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate } from './data/db.ts';
import { httpDirectory } from './clients/directory.ts';
import { CHANNEL } from './data/repository.ts';
import { SHOP_CHAT_CHANNEL } from './data/shop-chat.ts';

// Metrics Prometheus trên cổng nội bộ riêng (METRICS_PORT), không qua gateway.
startMetricsServer(metricsPortFromEnv());

const config = loadConfig();
// Tạo database riêng của chat nếu chưa có (cần quyền CREATEDB; không có quyền thì database phải được tạo sẵn).
await ensureDatabase(config.databaseUrl).catch(error => console.warn('Không tự tạo được database chat:', error.message));
const db = createDb(config.databaseUrl);
// Triển khai thật (Kubernetes) chạy migration bằng Job riêng trước khi rollout: đặt MIGRATE_ON_START=false.
if (process.env.MIGRATE_ON_START !== 'false') await migrate(db, message => console.log(message));

const listen = (channel: string) => new PgListener({
  databaseUrl: config.databaseUrl, channel,
  log: { info: message => console.log(message), warn: (obj, message) => console.warn(message, obj) },
}).start();
const listener = listen(CHANNEL);
const shopChatListener = listen(SHOP_CHAT_CHANNEL);
const directory = httpDirectory(
  createInternalClient({ name: 'tài khoản', baseUrl: config.identityUrl, key: config.internalApiKey }),
  createInternalClient({ name: 'cửa hàng', baseUrl: config.coreUrl, key: config.internalApiKey }),
  error => console.warn('Không lấy được tên shop từ core:', (error as Error).message),
);
const app = await buildApp({ config, db, directory, listener, shopChatListener });
await app.listen({ host: config.host, port: config.port });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    app.log.info(`Nhận ${signal}, đang dừng...`);
    await app.close();
    await Promise.all([listener.close(), shopChatListener.close()]);
    await db.end().catch(() => {});
    process.exit(0);
  });
}
